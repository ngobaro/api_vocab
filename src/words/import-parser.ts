export interface ParsedItem {
  line: number;
  term: string;
  pos: string | null;
  meaning: string;
}
export interface ParseError {
  line: number;
  raw: string;
  reason: string;
}

const POS_MAP: Record<string, string> = {
  n: 'N', noun: 'N',
  v: 'V', verb: 'V',
  adj: 'Adj', adjective: 'Adj',
  adv: 'Adv', adverb: 'Adv',
  prep: 'Prep', preposition: 'Prep',
  conj: 'Conj', conjunction: 'Conj',
  pron: 'Pron', pronoun: 'Pron',
  interj: 'Interj', phr: 'Phr', phrase: 'Phr', idiom: 'Idiom',
};

export function normalizePos(p?: string | null): string | null {
  if (!p) return null;
  const t = p.trim().replace(/\.$/, '');
  if (!t) return null;
  const k = t.toLowerCase();
  return POS_MAP[k] ?? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

// term (pos): meaning   — pos không bắt buộc
const LINE_RE = /^(?<term>[^():]+?)\s*(?:\((?<pos>[^)]*)\))?\s*:\s*(?<meaning>.+)$/;

export function parseVocabText(text: string): { items: ParsedItem[]; errors: ParseError[] } {
  const items: ParsedItem[] = [];
  const errors: ParseError[] = [];

  text.replace(/\r/g, '').split('\n').forEach((raw, idx) => {
    let s = raw
      .replace(/\uFEFF/g, '')
      .replace(/：/g, ':')
      .replace(/[\u00A0\u200B]/g, ' ')
      .trim();
    if (!s) return;
    s = s.replace(/^(?:[-*•]|\d+[.)])\s+/, ''); // bỏ gạch đầu dòng / số thứ tự

    const line = idx + 1;
    const m = LINE_RE.exec(s);
    if (!m?.groups) {
      errors.push({
        line,
        raw,
        reason: s.includes(':') ? 'Thiếu từ tiếng Anh hoặc sai định dạng' : 'Thiếu dấu ":" ngăn cách',
      });
      return;
    }
    const term = m.groups.term.trim().replace(/\s+/g, ' ');
    const meaning = m.groups.meaning.trim();
    if (!term || !meaning) {
      errors.push({ line, raw, reason: 'Thiếu từ hoặc nghĩa' });
      return;
    }
    if (term.length > 100) return void errors.push({ line, raw, reason: 'Từ quá dài (tối đa 100 ký tự)' });
    if (meaning.length > 500) return void errors.push({ line, raw, reason: 'Nghĩa quá dài (tối đa 500 ký tự)' });

    items.push({ line, term, pos: normalizePos(m.groups.pos), meaning });
  });

  return { items, errors };
}

export function keysOf(term: string, pos: string | null) {
  return {
    termKey: term.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase(),
    posKey: (pos ?? '').toLowerCase(),
  };
}
