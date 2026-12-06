import { addDays, diffDays, todayVN } from './date.util';
import { normalizePhone } from './phone.util';
import { levenshtein, normalizeTerm } from './text.util';

describe('phone', () => {
  it('chuẩn hóa về +84', () => {
    expect(normalizePhone('0912 345 678')).toBe('+84912345678');
    expect(normalizePhone('+84912345678')).toBe('+84912345678');
    expect(normalizePhone('84912345678')).toBe('+84912345678');
  });
  it('từ chối số sai', () => {
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('0212345678')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
  });
});

describe('date', () => {
  it('addDays/diffDays qua tháng, năm', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffDays('2027-01-01', '2026-12-31')).toBe(1);
  });
  it('todayVN dùng giờ Việt Nam (UTC+7)', () => {
    expect(todayVN(new Date('2026-12-05T18:00:00Z'))).toBe('2026-12-06'); // 01:00 sáng 6/12 giờ VN
    expect(todayVN(new Date('2026-12-05T16:59:00Z'))).toBe('2026-12-05');
  });
});

describe('text', () => {
  it('normalizeTerm', () => {
    expect(normalizeTerm('  Don’t   STOP ')).toBe("don't stop");
  });
  it('levenshtein', () => {
    expect(levenshtein('apple', 'appel')).toBe(2);
    expect(levenshtein('apple', 'aple')).toBe(1);
    expect(levenshtein('a', 'a')).toBe(0);
  });
});
