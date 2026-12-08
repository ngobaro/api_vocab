import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import * as path from 'path';
import request from 'supertest';
import { AuthModule } from './auth/auth.module';
import { DecksModule } from './decks/decks.module';
import { ALL_ENTITIES } from './entities';
import { StatsModule } from './stats/stats.module';
import { StudyModule } from './study/study.module';
import { WordsModule } from './words/words.module';

process.env.JWT_SECRET = 'a'; process.env.JWT_REFRESH_SECRET = 'b';

describe('luồng chính (sql.js giả lập DB)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token = '';
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        TypeOrmModule.forRoot({ type: 'sqljs', entities: ALL_ENTITIES, synchronize: true } as any),
        AuthModule, DecksModule, WordsModule, StudyModule, StatsModule,
      ],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    http = request(app.getHttpServer());
  }, 60000);
  afterAll(() => app.close());

  it('đăng ký: mật khẩu 8-12 ký tự, SĐT hợp lệ, không trùng', async () => {
    await http.post('/api/auth/register').send({ phone: '0912345678', password: '1234567' }).expect(400);
    await http.post('/api/auth/register').send({ phone: '0912345678', password: '1234567890123' }).expect(400);
    await http.post('/api/auth/register').send({ phone: '123', password: '12345678' }).expect(400);
    const r = await http.post('/api/auth/register').send({ phone: '0912 345 678', password: '12345678' }).expect(201);
    token = r.body.accessToken;
    expect(r.body.user.phone).toBe('+84912345678');
    await http.post('/api/auth/register').send({ phone: '+84912345678', password: '12345678' }).expect(409);
    await http.post('/api/auth/login').send({ phone: '0912345678', password: 'saimatkhau' }).expect(401);
    await http.post('/api/auth/login').send({ phone: '0912345678', password: '12345678' }).expect(201);
    await http.get('/api/decks').expect(401);
  });

  let deckId = '';
  it('tạo kho + import file Word (xem trước rồi lưu)', async () => {
    deckId = (await http.post('/api/decks').set(auth()).send({ name: 'Test' }).expect(201)).body.id;
    const prev = await http.post(`/api/decks/${deckId}/words/import-file`).set(auth())
      .attach('file', path.join(__dirname, '../test/sample.docx')).expect(201);
    expect(prev.body.summary).toEqual({ valid: 3, duplicates: 1, errors: 1 });
    expect(prev.body.errors[0].line).toBe(4);
    const c = await http.post(`/api/decks/${deckId}/words/import-commit`).set(auth())
      .send({ items: prev.body.valid, duplicatePolicy: 'skip' }).expect(201);
    expect(c.body.inserted).toBe(3);
    // import lại: giờ cả 3 từ trùng trong DB
    const again = await http.post(`/api/decks/${deckId}/words/import-text`).set(auth()).send({ text: 'apple (N): quả táo' }).expect(201);
    expect(again.body.duplicates[0].reason).toBe('in_db');
    // thêm tay thêm vài từ để đủ đáp án nhiễu
    await http.post(`/api/decks/${deckId}/words/import-commit`).set(auth()).send({
      items: [{ term: 'cat', pos: 'N', meaning: 'mèo' }, { term: 'dog', pos: 'N', meaning: 'chó' }], duplicatePolicy: 'skip',
    }).expect(201);
    const list = await http.get('/api/decks').set(auth()).expect(200);
    expect(list.body[0]).toMatchObject({ wordCount: 5, dueCount: 5 });
  });

  it('khảo bài: sai thì phải khảo lại, thoát giữa chừng vẫn giữ %, tính chuỗi vàng', async () => {
    const s = await http.post('/api/study/sessions').set(auth()).send({ deckId, mode: 'mixed' }).expect(201);
    expect(s.body.cards).toHaveLength(5);
    expect(s.body.progress).toMatchObject({ planned: 5, answered: 0, percent: 0 });
    const words = (await http.get(`/api/decks/${deckId}/words`).set(auth())).body.items;
    const term = (id: string) => words.find((w: any) => w.id === id).term;

    const [c1, c2, c3] = s.body.cards;
    expect(c1.rounds.map((r: any) => r.mode)).toEqual(['choose', 'listen', 'type']); // mỗi từ học đủ 3 kiểu
    expect(c1.rounds[0].options).toContain(term(c1.wordId));

    const a1 = await http.post('/api/study/answer').set(auth())
      .send({ sessionId: s.body.session.id, wordId: c1.wordId, mode: 'choose', answer: term(c1.wordId) }).expect(201);
    expect(a1.body.isCorrect).toBe(true);
    expect(a1.body.streak.current).toBe(1);

    const a2 = await http.post('/api/study/answer').set(auth())
      .send({ sessionId: s.body.session.id, wordId: c2.wordId, mode: 'type', answer: 'sai-hoan-toan' }).expect(201);
    expect(a2.body.isCorrect).toBe(false);
    expect(a2.body.requeue.needCorrect).toBe(1);
    expect(a2.body.correctAnswer.term).toBe(term(c2.wordId));

    // sai chính tả 1 ký tự => vẫn sai nhưng có cờ almost
    const t3 = term(c3.wordId);
    const a3 = await http.post('/api/study/answer').set(auth())
      .send({ sessionId: s.body.session.id, wordId: c3.wordId, mode: 'type', answer: t3.slice(0, -1) }).expect(201);
    expect(a3.body).toMatchObject({ isCorrect: false, almost: true });

    // --- "vô tình thoát" rồi mở lại ---
    const list = await http.get('/api/decks').set(auth()).expect(200);
    expect(list.body[0].today).toMatchObject({ planned: 5, answered: 3, percent: 60 });

    const s2 = await http.post('/api/study/sessions').set(auth()).send({ deckId, mode: 'type' }).expect(201);
    const ids = s2.body.cards.map((c: any) => c.wordId);
    expect(ids).not.toContain(c1.wordId);          // từ đã đúng: hết hạn hôm nay
    expect(ids).toContain(c2.wordId);               // từ sai: còn phải khảo lại
    expect(ids).toContain(c3.wordId);
    expect(s2.body.progress).toMatchObject({ planned: 5, answered: 3 });

    // trả lời đúng từ đã sai => hết hạn; không tăng số từ "đã trả lời" vì đã tính rồi
    const fix = await http.post('/api/study/answer').set(auth())
      .send({ sessionId: s2.body.session.id, wordId: c2.wordId, mode: 'type', answer: ` ${term(c2.wordId).toUpperCase()} ` }).expect(201);
    expect(fix.body.isCorrect).toBe(true);
    expect(fix.body.progress.answered).toBe(3);
    expect(fix.body.streak.current).toBe(1); // cùng 1 ngày không cộng thêm

    // phiên cũ bị đánh dấu abandoned nên không trả lời tiếp được
    await http.post('/api/study/answer').set(auth())
      .send({ sessionId: s.body.session.id, wordId: c3.wordId, mode: 'type', answer: 'x' }).expect(400);
  });

  it('khảo nhiều kho / tất cả kho trong 1 phiên', async () => {
    const deck2 = (await http.post('/api/decks').set(auth()).send({ name: 'Kho 2' }).expect(201)).body.id;
    await http.post(`/api/decks/${deck2}/words/import-commit`).set(auth()).send({
      items: [{ term: 'sun', pos: 'N', meaning: 'mặt trời' }, { term: 'moon', pos: 'N', meaning: 'mặt trăng' }, { term: 'star', pos: 'N', meaning: 'ngôi sao' }],
      duplicatePolicy: 'skip',
    }).expect(201);

    // chưa chọn kho nào => lỗi rõ ràng
    await http.post('/api/study/sessions').set(auth()).send({ mode: 'type' }).expect(400);

    // tất cả kho: có thẻ của cả 2 kho, mỗi thẻ gắn deckId + deckName
    const all = await http.post('/api/study/sessions').set(auth()).send({ allDecks: true, mode: 'type' }).expect(201);
    const byDeck = (id: string) => all.body.cards.filter((c: any) => c.deckId === id);
    expect(byDeck(deck2)).toHaveLength(3);
    expect(byDeck(deckId).length).toBeGreaterThan(0);
    expect(all.body.cards.find((c: any) => c.deckId === deck2).deckName).toBe('Kho 2');
    expect(Object.keys(all.body.progressByDeck).sort()).toEqual([deckId, deck2].sort());
    expect(all.body.progress.planned).toBe(
      all.body.progressByDeck[deckId].planned + all.body.progressByDeck[deck2].planned,
    );

    // trả lời 1 thẻ của kho 2: tiến độ được ghi đúng vào kho 2, không đụng kho 1
    const c = byDeck(deck2)[0];
    const sun = ['sun', 'moon', 'star'].find((t) => c.rounds[0].meaning === ({ sun: 'mặt trời', moon: 'mặt trăng', star: 'ngôi sao' } as any)[t])!;
    const ans = await http.post('/api/study/answer').set(auth())
      .send({ sessionId: all.body.session.id, wordId: c.wordId, mode: 'type', answer: sun }).expect(201);
    expect(ans.body).toMatchObject({ isCorrect: true, deckId: deck2 });
    expect(ans.body.progress).toMatchObject({ planned: 3, answered: 1 });

    const list = await http.get('/api/decks').set(auth()).expect(200);
    expect(list.body.find((d: any) => d.id === deck2).today).toMatchObject({ planned: 3, answered: 1 });

    // chọn đúng 1 phần: chỉ kho 2
    const only = await http.post('/api/study/sessions').set(auth()).send({ deckIds: [deck2], mode: 'type' }).expect(201);
    expect(only.body.cards.every((c: any) => c.deckId === deck2)).toBe(true);
    expect(only.body.cards).toHaveLength(2); // 1 từ đã trả lời đúng => hết hạn hôm nay

    await http.post(`/api/study/sessions/${only.body.session.id}/finish`).set(auth()).expect(201);
  });

  it('thống kê', async () => {
    const o = await http.get('/api/stats/overview').set(auth()).expect(200);
    expect(o.body.streak).toMatchObject({ current: 1, studiedToday: true });
    expect(o.body.todayAnswers).toBe(5);
    const d = await http.get(`/api/stats/decks/${deckId}`).set(auth()).expect(200);
    expect(d.body.weakWords.length).toBeGreaterThan(0);
    expect(d.body.retention.last7.total).toBe(4);
    const h = await http.get('/api/stats/heatmap').set(auth()).expect(200);
    expect(h.body).toHaveLength(1);
    const ex = await http.get(`/api/decks/${deckId}/export`).set(auth()).expect(200);
    expect(ex.text).toContain('apple (N): quả táo');
  });

  it('mỗi từ học qua cả 3 kiểu: chỉ vòng cuối (hoặc khi sai) mới tính vào tiến độ', async () => {
    const d3 = (await http.post('/api/decks').set(auth()).send({ name: 'Kho 3' }).expect(201)).body.id;
    await http.post(`/api/decks/${d3}/words/import-commit`).set(auth()).send({
      items: [{ term: 'red', meaning: 'đỏ' }, { term: 'blue', meaning: 'xanh dương' }, { term: 'green', meaning: 'xanh lá' }],
      duplicatePolicy: 'skip',
    }).expect(201);
    const words = (await http.get(`/api/decks/${d3}/words`).set(auth())).body.items;
    const term = (id: string) => words.find((w: any) => w.id === id).term;

    const s = await http.post('/api/study/sessions').set(auth()).send({ deckIds: [d3], modes: ['type', 'choose', 'listen'] }).expect(201);
    expect(s.body.cards).toHaveLength(3);
    const [c1, c2] = s.body.cards;
    expect(c1.rounds.map((r: any) => r.mode)).toEqual(['choose', 'listen', 'type']); // luôn đúng thứ tự dễ -> khó
    const ans = (c: any, answer: string, mode: string, finalRound: boolean) =>
      http.post('/api/study/answer').set(auth()).send({ sessionId: s.body.session.id, wordId: c.wordId, mode, answer, finalRound }).expect(201);

    const r1 = await ans(c1, term(c1.wordId), 'choose', false);
    expect(r1.body).toMatchObject({ isCorrect: true, word: { box: 0 }, progress: { planned: 3, answered: 0 } });
    const r2 = await ans(c1, term(c1.wordId), 'listen', false);
    expect(r2.body.word.box).toBe(0);
    const r3 = await ans(c1, term(c1.wordId), 'type', true);
    expect(r3.body).toMatchObject({ isCorrect: true, word: { box: 1 }, progress: { planned: 3, answered: 1 } });

    // sai ở vòng giữa: áp dụng ngay (tính vào tiến độ) và phải khảo lại
    const w1 = await ans(c2, 'zzz', 'choose', false);
    expect(w1.body.isCorrect).toBe(false);
    expect(w1.body.requeue).not.toBeNull();
    expect(w1.body.progress.answered).toBe(2);

    // mở phiên mới (như thoát ra rồi vào lại): từ đã xong không quay lại, từ làm dở / sai thì còn
    const again = await http.post('/api/study/sessions').set(auth()).send({ deckIds: [d3], modes: ['listen'] }).expect(201);
    expect(again.body.cards).toHaveLength(2);
    expect(again.body.cards.every((c: any) => c.rounds.length === 1 && c.rounds[0].mode === 'listen')).toBe(true);
    expect(again.body.progress).toMatchObject({ planned: 3, answered: 2 });
  });

  it('không xem được dữ liệu của người khác', async () => {
    const r = await http.post('/api/auth/register').send({ phone: '0987654321', password: 'abcdefgh' }).expect(201);
    await http.get(`/api/decks/${deckId}/words`).set({ Authorization: `Bearer ${r.body.accessToken}` }).expect(404);
  });
});
