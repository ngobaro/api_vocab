# Vocab Backend (NestJS + MySQL/TiDB)

API cho web học từ vựng tiếng Anh: kho học, import từ (text / Word), khảo bài 3 kiểu,
lặp lại ngắt quãng (từ sai xuất hiện dày hơn), tiến độ trong ngày, chuỗi vàng.

## Chạy local

```bash
cp .env.example .env          # sửa JWT_SECRET, JWT_REFRESH_SECRET
docker compose up -d          # MySQL local (hoặc trỏ DB_* tới TiDB Cloud)
npm install
npm run start:dev             # http://localhost:3000/api/health
npm test                      # 24 test (parser, thuật toán, luồng đầy đủ)
```

## Deploy

**TiDB Cloud:** lấy host/port/user/password, đặt `DB_SSL=true`. Lần đầu đặt `DB_SYNC=true` để tự tạo bảng,
sau đó đổi về `false` (về sau nên chuyển sang migration).

**Render (Web Service):** Build `npm ci && npm run build` · Start `npm run start:prod` · đặt toàn bộ biến trong `.env.example`
(`CORS_ORIGINS` = domain Vercel). Health check: `/api/health`.

**Vercel:** nên proxy `/api/*` sang Render bằng `vercel.json` rewrites để tránh lỗi cookie/CORS trên Safari:
```json
{ "rewrites": [{ "source": "/api/:path*", "destination": "https://TEN-APP.onrender.com/api/:path*" }] }
```
Hiện token trả trong body JSON (access 15 phút, refresh 30 ngày) - frontend giữ trong bộ nhớ/localStorage và gọi `/auth/refresh` khi hết hạn.

## API (prefix `/api`, trừ auth đều cần `Authorization: Bearer <accessToken>`)

| | |
|---|---|
| `POST /auth/register` `{phone, password(8-12)}` · `POST /auth/login` · `POST /auth/refresh` · `GET /auth/me` | |
| `GET/POST /decks` · `PATCH/DELETE /decks/:id` | danh sách kho kèm `wordCount`, `dueCount`, `today{planned,answered,percent}` |
| `GET /decks/:id/words?search&page&limit` · `POST /decks/:id/words` · `PATCH/DELETE /words/:id` | |
| `POST /decks/:id/words/import-text` `{text}` | xem trước: `valid / duplicates / errors` (chưa lưu) |
| `POST /decks/:id/words/import-file` (multipart `file` = .docx) | xem trước như trên |
| `POST /decks/:id/words/import-commit` `{items, duplicatePolicy: skip\|overwrite\|merge}` | lưu; từ mới đến hạn khảo ngay hôm nay |
| `GET /decks/:id/export` | xuất .txt đúng định dạng nhập · `POST /decks/:id/words/enrich-audio` lấy audio còn thiếu |
| `POST /study/sessions` `{deckId, mode: choose\|listen\|type\|mixed}` | trả `cards[]` + `progress` |
| `POST /study/answer` `{sessionId, wordId, mode, answer, responseMs}` | chấm + lưu NGAY; sai => `requeue{afterCards, needCorrect}` |
| `POST /study/sessions/:id/finish` | |
| `GET /stats/overview` · `/stats/decks/:id` · `/stats/heatmap?from&to` | chuỗi vàng, từ hay sai, retention 7/30 ngày |

### Định dạng nhập
```
apple (N) : quả táo
banana (N): chuối
```
Loại từ `(N)` không bắt buộc. Dòng lỗi được báo kèm số dòng, không làm hỏng cả file.

### Frontend cần làm gì với `cards`
- `choose`: hiện `meaning`, cho chọn trong `options`.
- `listen`: phát `audioUrl`; nếu `null` dùng `speechSynthesis.speak(speakText)`; user gõ lại từ.
- `type`: hiện `meaning`, user gõ từ tiếng Anh.
- Khi `answer` trả `requeue`, chèn lại thẻ đó sau `afterCards` thẻ; cần đúng `needCorrect` lần mới cho qua.
- Thoát giữa chừng: không cần làm gì, mỗi câu đã lưu. Mở lại gọi `POST /study/sessions` để tiếp tục.

## Quy tắc chính
- Mức nhớ `box` 0-6, khoảng cách ngày `[0,1,2,4,7,15,30]`. Đúng: lên 1 cấp. Sai: từ mới giữ 0, từ cũ tụt 2 cấp (tối thiểu 1), đến hạn ngay hôm nay.
- Ưu tiên khảo = số ngày quá hạn + tỉ lệ sai × 5 + (lapses ≥ 3 ? 3 : 0) + (từ mới ? 2 : 0).
- Hạn mức mỗi kho/ngày: `newPerDay` từ mới + `reviewPerDay` từ ôn. Từ vừa sai luôn được giữ lại trong hàng đợi.
- % hoàn thành kho = số từ khác nhau đã trả lời hôm nay / số từ kế hoạch hôm nay.
- Chuỗi vàng: tính khi trong ngày (giờ Việt Nam) có ≥ `STREAK_MIN_ANSWERS` câu trả lời ở bất kỳ kho nào.
- Sai chính tả 1 ký tự (dạng nghe/gõ): vẫn tính sai nhưng trả `almost: true` để UI báo "gần đúng".

## Đã kiểm tra / chưa kiểm tra
Đã test: parser, thuật toán, SĐT, múi giờ, và cả luồng (đăng ký → import Word → khảo → thoát giữa chừng → chuỗi vàng → thống kê → cách ly dữ liệu giữa user) chạy trên DB giả lập sql.js.
**Chưa chạy trên MySQL/TiDB thật** và chưa gọi thật Free Dictionary API (lấy audio): hãy thử khi có DB.
