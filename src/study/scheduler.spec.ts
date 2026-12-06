import { applyAnswer, modeForBox, priority, ProgressState } from './scheduler';

const base = (o: Partial<ProgressState> = {}): ProgressState => ({
  box: 0, nextReviewAt: '2026-12-06', correctCount: 0, wrongCount: 0, currentCorrectStreak: 0, lapses: 0, ...o,
});

describe('scheduler', () => {
  it('đúng: lên box và dãn lịch theo INTERVALS', () => {
    const a = applyAnswer(base(), true, '2026-12-06');
    expect(a.box).toBe(1);
    expect(a.nextReviewAt).toBe('2026-12-07');
    const b = applyAnswer(a, true, '2026-12-07');
    expect(b.box).toBe(2);
    expect(b.nextReviewAt).toBe('2026-12-09');
  });

  it('đạt box tối đa 6 thì 30 ngày', () => {
    const p = applyAnswer(base({ box: 6 }), true, '2026-12-06');
    expect(p.box).toBe(6);
    expect(p.nextReviewAt).toBe('2027-01-05');
  });

  it('sai: từ mới giữ box 0, đến hạn ngay hôm nay', () => {
    const p = applyAnswer(base(), false, '2026-12-06');
    expect(p.box).toBe(0);
    expect(p.nextReviewAt).toBe('2026-12-06');
    expect(p.wrongCount).toBe(1);
  });

  it('sai: từ đã nhớ tụt 2 cấp, tăng lapses, reset chuỗi đúng', () => {
    const p = applyAnswer(base({ box: 5, currentCorrectStreak: 4 }), false, '2026-12-06');
    expect(p.box).toBe(3);
    expect(p.lapses).toBe(1);
    expect(p.currentCorrectStreak).toBe(0);
  });

  it('sai ở box 2 không tụt dưới 1', () => {
    expect(applyAnswer(base({ box: 2 }), false, '2026-12-06').box).toBe(1);
  });

  it('từ hay sai có ưu tiên cao hơn từ ít sai', () => {
    const weak = base({ box: 2, correctCount: 1, wrongCount: 4, lapses: 3 });
    const strong = base({ box: 2, correctCount: 5, wrongCount: 0 });
    expect(priority(weak, '2026-12-06')).toBeGreaterThan(priority(strong, '2026-12-06'));
  });

  it('quá hạn càng lâu ưu tiên càng cao', () => {
    const late = base({ box: 3, nextReviewAt: '2026-12-01' });
    const ontime = base({ box: 3, nextReviewAt: '2026-12-06' });
    expect(priority(late, '2026-12-06')).toBeGreaterThan(priority(ontime, '2026-12-06'));
  });

  it('chế độ trộn theo box', () => {
    expect([0, 1, 2, 3, 4, 6].map(modeForBox)).toEqual(['choose', 'choose', 'listen', 'listen', 'type', 'type']);
  });
});
