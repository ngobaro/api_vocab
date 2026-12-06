/** Chuẩn hóa SĐT di động VN về dạng +84xxxxxxxxx. Trả null nếu không hợp lệ. */
export function normalizePhone(raw: string): string | null {
  const s = (raw ?? '').replace(/[\s.\-()]/g, '');
  const m = /^(?:\+?84|0)([35789]\d{8})$/.exec(s);
  return m ? `+84${m[1]}` : null;
}
