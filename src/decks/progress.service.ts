import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { DailyDeckProgress, ReviewLog, Word } from '../entities';

export type CardMode = 'choose' | 'listen' | 'type';
export const ALL_MODES: CardMode[] = ['choose', 'listen', 'type']; // thứ tự dễ -> khó

/**
 * Tiến độ hôm nay của 1 kho, tính theo "nhiệm vụ" = (từ × kiểu).
 * Một nhiệm vụ xong khi từ đó được trả lời ĐÚNG ở kiểu đó trong lượt học hiện tại.
 */
export interface ProgressView {
  pass: number; // lượt học (1 = theo lịch, >= 2 = học lại)
  planned: number; // số từ trong kế hoạch hôm nay
  tasksTotal: number; // planned × số kiểu khả dụng
  tasksDone: number;
  percent: number; // 0..100, chỉ = 100 khi xong hết
  wordsDone: number; // số từ đã xong đủ các kiểu
  modes: Record<CardMode, { done: number; total: number }>;
  correct: number; // số câu đúng/sai trong lượt này
  wrong: number;
  availableModes: CardMode[];
}

export function emptyView(): ProgressView {
  return {
    pass: 1, planned: 0, tasksTotal: 0, tasksDone: 0, percent: 0, wordsDone: 0,
    modes: { choose: { done: 0, total: 0 }, listen: { done: 0, total: 0 }, type: { done: 0, total: 0 } },
    correct: 0, wrong: 0, availableModes: [...ALL_MODES],
  };
}

export function sumViews(list: ProgressView[]): ProgressView {
  const out = emptyView();
  out.availableModes = [];
  for (const v of list) {
    out.pass = Math.max(out.pass, v.pass);
    out.planned += v.planned;
    out.tasksTotal += v.tasksTotal;
    out.tasksDone += v.tasksDone;
    out.wordsDone += v.wordsDone;
    out.correct += v.correct;
    out.wrong += v.wrong;
    for (const m of ALL_MODES) {
      out.modes[m].done += v.modes[m].done;
      out.modes[m].total += v.modes[m].total;
    }
    for (const m of v.availableModes) if (!out.availableModes.includes(m)) out.availableModes.push(m);
  }
  out.percent = pct(out.tasksDone, out.tasksTotal);
  return out;
}

const pct = (done: number, total: number) => (total > 0 ? Math.min(100, Math.floor((done / total) * 100)) : 0);

@Injectable()
export class ProgressService {
  constructor(private ds: DataSource) {}

  /** Kiểu "chọn thẻ" cần ≥ 2 từ khác nhau trong kho để có đáp án nhiễu; thiếu thì kiểu này không khả dụng (không tính vào tổng). */
  async availableModes(deckId: string, em: EntityManager = this.ds.manager): Promise<CardMode[]> {
    const r = await em.createQueryBuilder(Word, 'w').select('COUNT(DISTINCT w.termKey)', 'n').where('w.deckId = :deckId', { deckId }).getRawOne();
    return Number(r?.n ?? 0) >= 2 ? [...ALL_MODES] : ['listen', 'type'];
  }

  /** Tập "wordId|mode" đã làm đúng trong lượt `pass` của ngày `day`. */
  async doneKeys(userId: string, deckId: string, day: string, pass: number, em: EntityManager = this.ds.manager): Promise<Set<string>> {
    const rows = await em.find(ReviewLog, { where: { userId, deckId, day, passNo: pass, isCorrect: true }, select: { wordId: true, mode: true } });
    return new Set(rows.map((r) => `${r.wordId}|${r.mode}`));
  }

  /** Dùng `em` khi gọi trong transaction để thấy dữ liệu vừa ghi. */
  async view(userId: string, deckId: string, day: string, em: EntityManager = this.ds.manager, dpIn?: DailyDeckProgress | null): Promise<ProgressView> {
    const dp = dpIn === undefined ? await em.findOne(DailyDeckProgress, { where: { userId, deckId, day } }) : dpIn;
    if (!dp) return emptyView();

    const avail = await this.availableModes(deckId, em);
    const keys = await this.doneKeys(userId, deckId, day, dp.passNo, em);
    const ids = [...new Set([...keys].map((k) => k.split('|')[0]))];
    const alive = ids.length ? new Set((await em.find(Word, { where: { id: In(ids) }, select: { id: true } })).map((w) => w.id)) : new Set<string>();

    const perWord = new Map<string, Set<CardMode>>();
    for (const k of keys) {
      const [wid, m] = k.split('|') as [string, CardMode];
      if (!alive.has(wid) || !avail.includes(m)) continue; // bỏ từ đã xóa / kiểu không khả dụng
      if (!perWord.has(wid)) perWord.set(wid, new Set());
      perWord.get(wid)!.add(m);
    }

    const planned = Math.max(dp.plannedCount, perWord.size);
    const modes = emptyView().modes;
    for (const m of ALL_MODES) modes[m].total = avail.includes(m) ? planned : 0;
    for (const set of perWord.values()) for (const m of set) modes[m].done += 1;

    const tasksDone = ALL_MODES.reduce((n, m) => n + modes[m].done, 0);
    const tasksTotal = ALL_MODES.reduce((n, m) => n + modes[m].total, 0);
    const wordsDone = [...perWord.values()].filter((s) => avail.every((m) => s.has(m))).length;

    return {
      pass: dp.passNo, planned, tasksTotal, tasksDone, percent: pct(tasksDone, tasksTotal), wordsDone, modes,
      correct: dp.correctCount, wrong: dp.wrongCount, availableModes: avail,
    };
  }
}
