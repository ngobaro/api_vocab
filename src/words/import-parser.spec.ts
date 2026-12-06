import { keysOf, parseVocabText } from './import-parser';

describe('parseVocabText', () => {
  it('đọc đúng định dạng chuẩn của user', () => {
    const { items, errors } = parseVocabText('apple(N) : quả táo\nbanana (N): chuối');
    expect(errors).toEqual([]);
    expect(items.map((i) => [i.term, i.pos, i.meaning])).toEqual([
      ['apple', 'N', 'quả táo'],
      ['banana', 'N', 'chuối'],
    ]);
  });

  it('pos không bắt buộc, chuẩn hóa pos, cụm từ nhiều chữ', () => {
    const { items } = parseVocabText('run (v): chạy\nlook up (phr): tra cứu\nhello: xin chào\nbig (adj.): to');
    expect(items.map((i) => i.pos)).toEqual(['V', 'Phr', null, 'Adj']);
    expect(items[1].term).toBe('look up');
  });

  it('bỏ dòng trống, số thứ tự, dấu : full-width, nghĩa chứa dấu :', () => {
    const { items, errors } = parseVocabText('\n1. cat (N)：con mèo\n\n- note (N): ghi chú: lời nhắn\n');
    expect(errors).toHaveLength(0);
    expect(items).toHaveLength(2);
    expect(items[1].meaning).toBe('ghi chú: lời nhắn');
  });

  it('dòng lỗi không làm hỏng cả file và báo đúng số dòng', () => {
    const { items, errors } = parseVocabText('dog (N): chó\nthiếu dấu hai chấm\n: không có từ\ncat (N): ');
    expect(items).toHaveLength(1);
    expect(errors.map((e) => e.line)).toEqual([2, 3, 4]);
  });

  it('keysOf chuẩn hóa chữ thường', () => {
    expect(keysOf('  Look   UP ', 'Phr')).toEqual({ termKey: 'look up', posKey: 'phr' });
  });
});
