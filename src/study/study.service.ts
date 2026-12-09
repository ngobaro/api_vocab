import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { todayVN } from '../common/date.util';
import { levenshtein, normalizeTerm, shuffle } from '../common/text.util';
import { DecksService } from '../decks/decks.service';
import { CardMode, ProgressService, ProgressView, sumViews } from '../decks/progress.service';
import { DailyDeckProgress, Deck, ReviewLog, StudySession, Word, WordProgress } from '../entities';
import { StreakService } from '../stats/streak.service';
import { AnswerDto, StartSessionDto } from './study.dto';
import { applyAnswer, priority } from './scheduler';

@Injectable()
export class StudyService {
  constructor(
    private ds: DataSource,
    private decks: DecksService,
    private streak: StreakService,
    private progress: ProgressService,
  ) {}

  /**
   * Bắt đầu / tiếp tục khảo 1 kho, nhiều kho hoặc tất cả kho.
   * Hàng đợi = các "nhiệm vụ" (từ × kiểu) CHƯA xong trong lượt hiện tại, đã xáo trộn.
   * restart=true => "Học lại": mở lượt học mới (tiến độ từng kiểu tính lại từ 0).
   */
  async start(userId: string, dto: StartSessionDto) {
    const decks = await this.resolveDecks(userId, dto);
    const modes = this.resolveModes(dto);
    const today = todayVN();

    // mỗi user chỉ có 1 phiên đang chạy; phiên cũ bị bỏ ngang => abandoned (tiến độ đã lưu theo từng câu)
    await this.ds.getRepository(StudySession).update({ userId, status: 'in_progress' }, { status: 'abandoned', endedAt: new Date() });
    const sessions = this.ds.getRepository(StudySession);
    const session = await sessions.save(
      sessions.create({ userId, deckId: decks[0].id, mode: modes.length === 3 ? 'mixed' : modes.length === 1 ? modes[0] : 'multi', status: 'in_progress', lastActivityAt: new Date() }),
    );

    const parts: { deck: Deck; cards: any[]; view: ProgressView }[] = [];
    for (const deck of decks) parts.push({ deck, ...(await this.buildQueue(userId, deck, today, modes, !!dto.restart)) });

    const progressByDeck = Object.fromEntries(parts.map((p) => [p.deck.id, p.view]));
    return {
      session: { id: session.id, mode: session.mode, modes },
      progress: sumViews(parts.map((p) => p.view)),
      progressByDeck,
      cards: shuffle(parts.flatMap((p) => p.cards)), // xáo trộn cả các kho với nhau
    };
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

      let dp = await em.findOne(DailyDeckProgress, { where: { userId, deckId: word.deckId, day: today } });
      if (!dp) dp = em.create(DailyDeckProgress, { userId, deckId: word.deckId, day: today, passNo: 1, plannedCount: 1, answeredCount: 0, correctCount: 0, wrongCount: 0 });

      // Lịch ôn dài hạn (box) chỉ đổi ở lượt 1 (không phải "học lại"):
      //  - sai: áp dụng ngay (tụt box, phải khảo lại)
      //  - đúng: chỉ ở vòng cuối của từ và chỉ 1 lần/ngày (khi từ còn đang đến hạn) => học nhiều kiểu không làm từ "lên cấp" nhiều lần
      const practice = dp.passNo >= 2;
      const applyProgress = !practice && (!isCorrect || (dto.finalRound !== false && prog.nextReviewAt <= today));
      const before = prog.box;
      if (applyProgress) {
        Object.assign(prog, applyAnswer(prog, isCorrect, today), { lastReviewedAt: new Date() });
        await em.save(prog);
      }

      await em.save(
        em.create(ReviewLog, {
          sessionId: session.id, wordId: word.id, userId, deckId: word.deckId, day: today, passNo: dp.passNo,
          mode: dto.mode, isCorrect, userAnswer: dto.answer.slice(0, 500),
          responseMs: dto.responseMs ?? 0, boxBefore: before, boxAfter: prog.box,
        }),
      );

      if (isCorrect) dp.correctCount += 1; else dp.wrongCount += 1;
      await em.save(dp);

      session.lastActivityAt = new Date();
      await em.save(session);

      const streak = await this.streak.recordAnswer(em, userId, today);
      const view = await this.progress.view(userId, word.deckId, today, em, dp);

      return {
        isCorrect,
        almost,
        deckId: word.deckId,
        practice,
        correctAnswer: { term: word.term, pos: word.pos, meaning: word.meaning, example: word.example, audioUrl: word.audioUrl },
        // sai => client chèn lại đúng vòng này sau vài thẻ nữa, tới khi trả lời đúng đủ số lần
        requeue: isCorrect ? null : { afterCards: 3 + Math.floor(Math.random() * 3), needCorrect: prog.lapses >= 3 ? 2 : 1 },
        word: { box: prog.box, nextReviewAt: prog.nextReviewAt },
        progress: view,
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

  private async buildQueue(userId: string, deck: Deck, today: string, modes: CardMode[], restart: boolean) {
    const logRepo = this.ds.getRepository(ReviewLog);
    const dpRepo = this.ds.getRepository(DailyDeckProgress);
    const wordRepo = this.ds.getRepository(Word);
    const progRepo = this.ds.getRepository(WordProgress);

    // Các từ đã đụng tới hôm nay (mọi lượt) -> luôn nằm trong kế hoạch hôm nay
    const logs = await logRepo.find({ where: { userId, deckId: deck.id, day: today }, select: { wordId: true, boxBefore: true, passNo: true } });
    const touchedIds = new Set(logs.map((l) => l.wordId));
    const newIds = new Set(logs.filter((l) => l.boxBefore === 0).map((l) => l.wordId));

    let dp = await dpRepo.findOne({ where: { userId, deckId: deck.id, day: today } });
    if (!dp) dp = dpRepo.create({ userId, deckId: deck.id, day: today, passNo: 1, plannedCount: 0, answeredCount: 0, correctCount: 0, wrongCount: 0 });

    // "Học lại": mở lượt mới, nhưng chỉ khi lượt hiện tại đã có câu trả lời (tránh F5/bấm 2 lần làm tăng lượt)
    if (restart && logs.some((l) => l.passNo === dp.passNo)) {
      dp.passNo += 1;
      dp.correctCount = 0;
      dp.wrongCount = 0;
    }

    // Từ đến hạn theo lịch ôn
    const due = await progRepo
      .createQueryBuilder('p')
      .where('p.deckId = :d AND p.nextReviewAt <= :t', { d: deck.id, t: today })
      .getMany();
    const fresh = due
      .filter((p) => !touchedIds.has(p.wordId))
      .map((p) => ({ p, score: priority(p, today) }))
      .sort((a, b) => b.score - a.score);

    // Kế hoạch hôm nay: từ đã đụng ∪ từ đến hạn chưa đụng (có hạn mức/ngày). Lượt "học lại" (>= 2) chỉ gồm từ đã học hôm nay.
    const planIds = new Set<string>(touchedIds);
    if (dp.passNo === 1) {
      const newCap = Math.max(0, deck.newPerDay - newIds.size);
      const reviewCap = Math.max(0, deck.reviewPerDay - (touchedIds.size - newIds.size));
      for (const x of fresh.filter((x) => x.p.box === 0).slice(0, newCap)) planIds.add(x.p.wordId);
      for (const x of fresh.filter((x) => x.p.box > 0).slice(0, reviewCap)) planIds.add(x.p.wordId);
    }

    // Học lại khi chưa học gì hôm nay và không có từ đến hạn: luyện tập ngẫu nhiên một ít từ của kho (không đổi lịch ôn)
    if (restart && planIds.size === 0) {
      const all = await wordRepo.find({ where: { deckId: deck.id }, select: { id: true } });
      for (const w of shuffle(all).slice(0, Math.max(5, deck.newPerDay))) planIds.add(w.id);
      if (planIds.size) dp.passNo = Math.max(dp.passNo, 2);
    }

    const ids = [...planIds];
    const planWords = ids.length ? await wordRepo.find({ where: { id: In(ids) } }) : [];
    const progMap = new Map((ids.length ? await progRepo.find({ where: { wordId: In(ids) } }) : []).map((p) => [p.wordId, p]));

    dp.plannedCount = planWords.length;
    await dpRepo.save(dp);

    // Kho từ để tạo đáp án nhiễu cho dạng "chọn thẻ"
    const pool = await wordRepo.find({ where: { deckId: deck.id }, select: { id: true, term: true, termKey: true, pos: true } });
    const avail = await this.progress.availableModes(deck.id);
    const done = await this.progress.doneKeys(userId, deck.id, today, dp.passNo);

    const distractors = (w: Word) => {
      const seen = new Set([w.termKey]);
      return shuffle(pool.filter((x) => x.id !== w.id))
        .sort((a, b) => Number(b.pos === w.pos) - Number(a.pos === w.pos))
        .filter((x) => !seen.has(x.termKey) && !!seen.add(x.termKey))
        .slice(0, 3)
        .map((x) => x.term);
    };

    const cards: any[] = [];
    for (const w of planWords) {
      const box = progMap.get(w.id)?.box ?? 0;
      const isNew = box === 0 && dp.passNo === 1;
      // chỉ hỏi các kiểu được chọn mà từ này CHƯA làm đúng trong lượt này
      let needed = modes.filter((m) => avail.includes(m) && !done.has(`${w.id}|${m}`));
      if (!needed.length) continue;
      // từ mới: dễ -> khó cho dễ làm quen; từ đã biết / học lại: thứ tự kiểu ngẫu nhiên
      if (!isNew) needed = shuffle(needed);

      const rounds = needed.map((m) => {
        if (m === 'choose') return { mode: m, meaning: w.meaning, options: shuffle([w.term, ...distractors(w)]) };
        if (m === 'listen') return { mode: m, speakText: w.term, audioUrl: w.audioUrl }; // client phát audioUrl, null thì dùng giọng trình duyệt
        return { mode: m, meaning: w.meaning };
      });
      cards.push({ wordId: w.id, deckId: deck.id, deckName: deck.name, isNew, box, pos: w.pos, rounds });
    }

    const view = await this.progress.view(userId, deck.id, today, this.ds.manager, dp);
    return { cards: shuffle(cards), view };
  }
}
