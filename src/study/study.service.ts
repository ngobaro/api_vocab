import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { levenshtein, normalizeTerm, shuffle } from '../common/text.util';
import { todayVN } from '../common/date.util';
import { DecksService } from '../decks/decks.service';
import { DailyDeckProgress, Deck, ReviewLog, StudySession, Word, WordProgress } from '../entities';
import { StreakService } from '../stats/streak.service';
import { AnswerDto, StartSessionDto } from './study.dto';
import { applyAnswer, CardMode, priority } from './scheduler';

interface ProgressView { planned: number; answered: number; correct: number; wrong: number; percent: number }

@Injectable()
export class StudyService {
  constructor(private ds: DataSource, private decks: DecksService, private streak: StreakService) {}

  /** Bắt đầu / tiếp tục khảo 1 kho, nhiều kho hoặc tất cả kho: tạo phiên mới + hàng đợi các từ còn phải khảo hôm nay. */
  async start(userId: string, dto: StartSessionDto) {
    const decks = await this.resolveDecks(userId, dto);
    const modes = this.resolveModes(dto);
    const today = todayVN();

    // mỗi user chỉ có 1 phiên đang chạy; phiên cũ bị bỏ ngang => đánh dấu abandoned (tiến độ đã lưu theo từng câu)
    await this.ds.getRepository(StudySession).update({ userId, status: 'in_progress' }, { status: 'abandoned', endedAt: new Date() });
    const sessions = this.ds.getRepository(StudySession);
    const session = await sessions.save(
      sessions.create({ userId, deckId: decks[0].id, mode: modes.length === 3 ? 'mixed' : modes.length === 1 ? modes[0] : 'multi', status: 'in_progress', lastActivityAt: new Date() }),
    );

    const parts: { deck: Deck; cards: any[]; progress: ProgressView }[] = [];
    for (const deck of decks) parts.push({ deck, ...(await this.buildQueue(userId, deck, today, modes)) });

    // trộn đều các kho: lấy lần lượt 1 thẻ từ mỗi kho
    const cards: any[] = [];
    const longest = Math.max(0, ...parts.map((p) => p.cards.length));
    for (let i = 0; i < longest; i++) for (const p of parts) if (p.cards[i]) cards.push(p.cards[i]);

    const progressByDeck: Record<string, ProgressView> = {};
    for (const p of parts) progressByDeck[p.deck.id] = p.progress;
    const sum = (k: 'planned' | 'answered' | 'correct' | 'wrong') => parts.reduce((n, p) => n + p.progress[k], 0);
    const planned = sum('planned');
    const answered = sum('answered');
    const progress = {
      planned, answered, correct: sum('correct'), wrong: sum('wrong'),
      percent: planned > 0 ? Math.min(100, Math.round((answered / planned) * 100)) : 0,
    };

    return { session: { id: session.id, mode: session.mode, modes }, progress, progressByDeck, cards };
  }

  private resolveModes(dto: StartSessionDto): CardMode[] {
    const ALL: CardMode[] = ['choose', 'listen', 'type']; // thứ tự dễ -> khó
    const picked: string[] = dto.modes?.length ? dto.modes : !dto.mode || dto.mode === 'mixed' ? ALL : [dto.mode];
    return ALL.filter((m) => picked.includes(m));
  }

  private async resolveDecks(userId: string, dto: StartSessionDto): Promise<Deck[]> {
    if (dto.allDecks) {
      const all = await this.ds.getRepository(Deck).find({ where: { userId }, order: { createdAt: 'ASC' } });
      if (!all.length) throw new BadRequestException('Bạn chưa có kho nào');
      return all;
    }
    const ids = [...new Set(dto.deckIds?.length ? dto.deckIds : dto.deckId ? [dto.deckId] : [])];
    if (!ids.length) throw new BadRequestException('Hãy chọn ít nhất 1 kho để khảo');
    return Promise.all(ids.map((id) => this.decks.getOwned(userId, id)));
  }

  async answer(userId: string, dto: AnswerDto) {
    const today = todayVN();

    return this.ds.transaction(async (em) => {
      const session = await em.findOne(StudySession, { where: { id: dto.sessionId, userId } });
      if (!session) throw new NotFoundException('Không tìm thấy phiên khảo');
      if (session.status !== 'in_progress') throw new BadRequestException('Phiên khảo đã kết thúc, hãy bắt đầu phiên mới');

      const word = await em.findOne(Word, { where: { id: dto.wordId, userId } });
      const prog = word && (await em.findOne(WordProgress, { where: { wordId: word.id } }));
      if (!word || !prog) throw new NotFoundException('Không tìm thấy từ');

      // chấm bài
      const given = normalizeTerm(dto.answer);
      const isCorrect = given === word.termKey;
      const almost = !isCorrect && dto.mode !== 'choose' && given.length > 0 && levenshtein(given, word.termKey) === 1;

      // cập nhật tiến độ từ
      // Mỗi từ được hỏi qua nhiều kiểu (vòng). Sai => áp dụng ngay. Đúng ở vòng chưa cuối => chỉ ghi nhận, chưa lên mức nhớ.
      const applyProgress = !isCorrect || dto.finalRound !== false;
      const alreadyCountedToday = !!prog.lastReviewedAt && todayVN(new Date(prog.lastReviewedAt)) === today;
      const before = prog.box;
      if (applyProgress) {
        Object.assign(prog, applyAnswer(prog, isCorrect, today), { lastReviewedAt: new Date() });
        await em.save(prog);
      }

      await em.save(
        em.create(ReviewLog, {
          sessionId: session.id, wordId: word.id, userId, deckId: word.deckId, day: today,
          mode: dto.mode, isCorrect, userAnswer: dto.answer.slice(0, 500),
          responseMs: dto.responseMs ?? 0, boxBefore: before, boxAfter: prog.box,
        }),
      );

      // tiến độ trong ngày của kho (lưu NGAY => thoát giữa chừng không mất)
      let dp = await em.findOne(DailyDeckProgress, { where: { userId, deckId: word.deckId, day: today } });
      if (!dp) dp = em.create(DailyDeckProgress, { userId, deckId: word.deckId, day: today, plannedCount: 1, answeredCount: 0, correctCount: 0, wrongCount: 0 });
      if (applyProgress && !alreadyCountedToday) dp.answeredCount += 1; // từ được tính là "đã khảo" khi có kết quả tính vào tiến độ
      if (isCorrect) dp.correctCount += 1; else dp.wrongCount += 1;
      dp.plannedCount = Math.max(dp.plannedCount, dp.answeredCount);
      await em.save(dp);

      session.lastActivityAt = new Date();
      await em.save(session);

      const streak = await this.streak.recordAnswer(em, userId, today);

      return {
        isCorrect,
        almost,
        deckId: word.deckId,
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
    return { status: s.status };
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

  private async buildQueue(userId: string, deck: Deck, today: string, modes: CardMode[]) {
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
    // "đã khảo xong" = từ đã có kết quả tính vào tiến độ hôm nay (không tính các từ mới chỉ làm dở vài vòng)
    const touched = answeredIds.size
      ? await this.ds.getRepository(WordProgress).find({ where: { wordId: In([...answeredIds]) }, select: { wordId: true, lastReviewedAt: true } })
      : [];
    dp.answeredCount = touched.filter((t) => t.lastReviewedAt && todayVN(new Date(t.lastReviewedAt)) === today).length;
    await dpRepo.save(dp);

    // kho từ để tạo đáp án nhiễu cho dạng "chọn thẻ"
    const pool = await this.ds.getRepository(Word).find({ where: { deckId: deck.id }, select: { id: true, term: true, termKey: true, pos: true } });

    const cards = queue.map(({ p }) => {
      const w = p.word!;
      const distractors = () => {
        const seen = new Set([w.termKey]);
        return shuffle(pool.filter((x) => x.id !== w.id))
          .sort((a, b) => Number(b.pos === w.pos) - Number(a.pos === w.pos))
          .filter((x) => !seen.has(x.termKey) && !!seen.add(x.termKey))
          .slice(0, 3)
          .map((x) => x.term);
      };

      // mỗi từ có nhiều "vòng", mỗi vòng 1 kiểu: chọn thẻ -> nghe gõ -> gõ
      const rounds: any[] = [];
      for (const m of modes) {
        if (m === 'choose') {
          const d = distractors();
          if (d.length >= 1) rounds.push({ mode: 'choose', meaning: w.meaning, options: shuffle([w.term, ...d]) });
          // kho quá ít từ => bỏ vòng chọn thẻ
        } else if (m === 'listen') {
          // client phát audioUrl, nếu null thì dùng speechSynthesis đọc speakText
          rounds.push({ mode: 'listen', speakText: w.term, audioUrl: w.audioUrl });
        } else {
          rounds.push({ mode: 'type', meaning: w.meaning });
        }
      }
      if (!rounds.length) rounds.push({ mode: 'type', meaning: w.meaning });

      return { wordId: w.id, deckId: deck.id, deckName: deck.name, isNew: p.box === 0, box: p.box, pos: w.pos, rounds };
    });

    return { cards, progress: this.progressView(dp) };
  }
}
