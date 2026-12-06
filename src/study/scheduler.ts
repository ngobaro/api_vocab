import { addDays, diffDays } from '../common/date.util';

/** Khoảng cách (ngày) tới lần khảo kế tiếp theo mức nhớ (box). Index = box. */
export const INTERVALS = [0, 1, 2, 4, 7, 15, 30];
export const MAX_BOX = INTERVALS.length - 1; // 6

export interface ProgressState {
  box: number;
  nextReviewAt: string;
  correctCount: number;
  wrongCount: number;
  currentCorrectStreak: number;
  lapses: number;
}

/** Cập nhật tiến độ 1 từ sau khi trả lời (thuần, dễ test). */
export function applyAnswer<T extends ProgressState>(p: T, correct: boolean, today: string): T {
  if (correct) {
    const box = Math.min(p.box + 1, MAX_BOX);
    return {
      ...p,
      box,
      nextReviewAt: addDays(today, INTERVALS[box]),
      correctCount: p.correctCount + 1,
      currentCorrectStreak: p.currentCorrectStreak + 1,
    };
  }
  // Sai: từ mới giữ box 0; từ đã học tụt 2 cấp (tối thiểu 1) và phải khảo lại ngay hôm nay
  const box = p.box === 0 ? 0 : Math.max(p.box - 2, 1);
  return {
    ...p,
    box,
    nextReviewAt: today,
    wrongCount: p.wrongCount + 1,
    currentCorrectStreak: 0,
    lapses: p.box >= 2 ? p.lapses + 1 : p.lapses,
  };
}

/** Điểm ưu tiên: càng cao càng cần khảo sớm. */
export function priority(p: ProgressState, today: string): number {
  const overdue = Math.max(0, diffDays(today, p.nextReviewAt));
  const total = p.correctCount + p.wrongCount;
  const wrongRate = total ? p.wrongCount / total : 0;
  return overdue * 1 + wrongRate * 5 + (p.lapses >= 3 ? 3 : 0) + (p.box === 0 ? 2 : 0);
}

export type CardMode = 'choose' | 'listen' | 'type';

/** Chế độ "trộn": từ mới -> chọn thẻ, quen hơn -> nghe, chắc -> gõ. */
export function modeForBox(box: number): CardMode {
  if (box <= 1) return 'choose';
  if (box <= 3) return 'listen';
  return 'type';
}
