import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { levenshtein, normalizeTerm, shuffle } from '../common/text.util';
import { todayVN } from '../common/date.util';
import { DecksService } from '../decks/decks.service';
import { DailyDeckProgress, Deck, ReviewLog, StudySession, Word, WordProgress } from '../entities';
import { StreakService } from '../stats/streak.service';
import { AnswerDto, StartSessionDto } from './study.dto';
import { applyAnswer, CardMode, modeForBox, priority } from './scheduler';

@Injectable()
export class StudyService {
  constructor(private ds: DataSource, private decks: DecksService, private streak: StreakService) {}

  /** Bắt đầu / tiếp tục khảo: tạo phiên mới + hàng đợi các từ còn phải khảo hôm nay. */
  async start(userId: string, dto: StartSessionDto) {
    const deck = await this.decks.getOwned(userId, dto.deckId);
    const today = todayVN();

    await this.ds.getRepository(StudySession).update(
      { userId, deckId: deck.id, status: 'in_progress' },
      { status: 'abandoned', endedAt: new Date() },
    );
    const sessions = this.ds.getRepository(StudySession);
    const session = await sessions.save(
      sessions.create({ userId, deckId: deck.id, mode: dto.mode, status: 'in_progress', lastActivityAt: new Date() }),
    );

    const { cards, progress } = await this.buildQueue(userId, deck, today, dto.mode);
    return { session: { id: session.id, mode: session.mode }, progress, cards };
  }

  async answer(userId: string, dto: AnswerDto) {
    const today = todayVN();

    return this.ds.transaction(async (em) => {
      const session = await em.findOne(StudySession, { where: { id: dto.sessionId, userId } });
      if (!session) throw new NotFoundException('Không tìm thấy phiên khảo');
      if (session.status !== 'in_progress') throw new BadRequestException('Phiên khảo đã kết thúc, hãy bắt đầu phiên mới');

      const word = await em.findOne(Word, { where: { id: dto.wordId, userId, deckId: session.deckId } });
      const prog = word && (await em.findOne(WordProgress, { where: { wordId: word.id } }));
      if (!word || !prog) throw new NotFoundException('Không tìm thấy từ');

      // chấm bài
      const given = normalizeTerm(dto.answer);
      const isCorrect = given === word.termKey;
      const almost = !isCorrect && dto.mode !== 'choose' && given.length > 0 && levenshtein(given, word.termKey) === 1;

      // cập nhật tiến độ từ
      const before = prog.box;
      const next = applyAnswer(prog, isCorrect, today);
      Object.assign(prog, next, { lastReviewedAt: new Date() });
      await em.save(prog);

      // lần đầu trả lời từ này trong ngày?
      const answeredBefore = await em.count(ReviewLog, { where: { wordId: word.id, userId, day: today } });

      await em.save(
        em.create(ReviewLog, {
          sessionId: session.id, wordId: word.id, userId, deckId: session.deckId, day: today,
          mode: dto.mode, isCorrect, userAnswer: dto.answer.slice(0, 500),
          responseMs: dto.responseMs ?? 0, boxBefore: before, boxAfter: prog.box,
        }),
      );

      // tiến độ trong ngày của kho (lưu NGAY => thoát giữa chừng không mất)
      let dp = await em.findOne(DailyDeckProgress, { where: { userId, deckId: session.deckId, day: today } });
      if (!dp) dp = em.create(DailyDeckProgress, { userId, deckId: session.deckId, day: today, plannedCount: 1, answeredCount: 0, correctCount: 0, wrongCount: 0 });
      if (answeredBefore === 0) dp.answeredCount += 1;
      if (isCorrect) dp.correctCount += 1; else dp.wrongCount += 1;
      dp.plannedCount = Math.max(dp.plannedCount, dp.answeredCount);
      await em.save(dp);

      session.lastActivityAt = new Date();
      await em.save(session);

      const streak = await this.streak.recordAnswer(em, userId, today);

      return {
        isCorrect,
        almost,
        correctAnswer: { term: word.term, pos: word.pos, meaning: word.meaning, example: word.example, audioUrl: word.audioUrl },
        // sai => client chèn lại từ này sau vài thẻ nữa, tới khi trả lời đúng đủ số lần
        requeue: isCorrect ? null : { afterCards: 3 + Math.floor(Math.random() * 3), needCorrect: prog.lapses >= 3 ? 2 : 1 },
        word: { box: prog.box, nextReviewAt: prog.nextReviewAt },
        progress: this.progressView(dp),
        streak,
      };
    });
  }

  async finish(userId: string, sessionId: string) {
    const sessions = this.ds.getRepository(StudySession);
    const s = await sessions.findOne({ where: { id: sessionId, userId } });
    if (!s) throw new NotFoundException('Không tìm thấy phiên khảo');
    if (s.status === 'in_progress') {
      s.status = 'completed';
      s.endedAt = new Date();
      await sessions.save(s);
    }
    const dp = await this.ds.getRepository(DailyDeckProgress).findOne({ where: { userId, deckId: s.deckId, day: todayVN() } });
    return { status: s.status, progress: this.progressView(dp) };
  }

  // ---------- internal ----------

  private progressView(dp: DailyDeckProgress | null) {
    const planned = dp?.plannedCount ?? 0;
    const answered = dp?.answeredCount ?? 0;
    return {
      planned,
      answered,
      correct: dp?.correctCount ?? 0,
      wrong: dp?.wrongCount ?? 0,
      percent: planned > 0 ? Math.min(100, Math.round((answered / planned) * 100)) : 0,
    };
  }

  private async buildQueue(userId: string, deck: Deck, today: string, sessionMode: string) {
    // Từ đã trả lời hôm nay (để tính hạn mức và để giữ lại các từ sai cần khảo lại)
    const logs = await this.ds.getRepository(ReviewLog).find({
      where: { userId, deckId: deck.id, day: today },
      select: { wordId: true, boxBefore: true },
    });
    const answeredIds = new Set<string>();
    const newIds = new Set<string>();
    for (const l of logs) {
      answeredIds.add(l.wordId);
      if (l.boxBefore === 0) newIds.add(l.wordId);
    }

    const due = await this.ds
      .getRepository(WordProgress)
      .createQueryBuilder('p')
      .innerJoinAndMapOne('p.word', Word, 'w', 'w.id = p.wordId')
      .where('p.deckId = :d AND p.nextReviewAt <= :t', { d: deck.id, t: today })
      .getMany();

    const scored = due.map((p) => ({ p, score: priority(p, today) })).sort((a, b) => b.score - a.score);

    const retries = scored.filter((x) => answeredIds.has(x.p.wordId));
    const fresh = scored.filter((x) => !answeredIds.has(x.p.wordId));
    const newCap = Math.max(0, deck.newPerDay - newIds.size);
    const reviewCap = Math.max(0, deck.reviewPerDay - (answeredIds.size - newIds.size));
    const queue = [
      ...retries,
      ...fresh.filter((x) => x.p.box === 0).slice(0, newCap),
      ...fresh.filter((x) => x.p.box > 0).slice(0, reviewCap),
    ];

    // chốt kế hoạch hôm nay = từ đã trả lời ∪ từ trong hàng đợi
    const plannedIds = new Set([...answeredIds, ...queue.map((x) => x.p.wordId)]);
    const dpRepo = this.ds.getRepository(DailyDeckProgress);
    let dp = await dpRepo.findOne({ where: { userId, deckId: deck.id, day: today } });
    if (!dp) dp = dpRepo.create({ userId, deckId: deck.id, day: today, answeredCount: 0, correctCount: 0, wrongCount: 0 });
    dp.plannedCount = plannedIds.size;
    dp.answeredCount = Math.max(dp.answeredCount, answeredIds.size);
    await dpRepo.save(dp);

    // kho từ để tạo đáp án nhiễu cho dạng "chọn thẻ"
    const pool = await this.ds.getRepository(Word).find({ where: { deckId: deck.id }, select: { id: true, term: true, termKey: true, pos: true } });

    const cards = queue.map(({ p }) => {
      const w = p.word!;
      let mode: CardMode = sessionMode === 'mixed' ? modeForBox(p.box) : (sessionMode as CardMode);
      let options: string[] | undefined;

      if (mode === 'choose') {
        const seen = new Set([w.termKey]);
        const distractors = shuffle(pool.filter((x) => x.id !== w.id))
          .sort((a, b) => Number(b.pos === w.pos) - Number(a.pos === w.pos))
          .filter((x) => !seen.has(x.termKey) && !!seen.add(x.termKey))
          .slice(0, 3)
          .map((x) => x.term);
        if (distractors.length < 1) mode = 'type'; // kho quá ít từ để chọn
        else options = shuffle([w.term, ...distractors]);
      }

      return {
        wordId: w.id,
        mode,
        isNew: p.box === 0,
        box: p.box,
        pos: w.pos,
        meaning: mode === 'listen' ? undefined : w.meaning,
        options,
        // dạng nghe: client phát audioUrl, nếu null thì dùng speechSynthesis đọc speakText
        speakText: mode === 'listen' ? w.term : undefined,
        audioUrl: mode === 'listen' ? w.audioUrl : undefined,
      };
    });

    return { cards, progress: this.progressView(dp) };
  }
}
