import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as mammoth from 'mammoth';
import { DataSource, In, Like, Repository } from 'typeorm';
import { DecksService } from '../decks/decks.service';
import { todayVN } from '../common/date.util';
import { Word, WordProgress } from '../entities';
import { AudioService } from './audio.service';
import { ImportCommitDto, ListWordsQuery, UpdateWordDto, WordInputDto } from './words.dto';
import { keysOf, normalizePos, parseVocabText } from './import-parser';

@Injectable()
export class WordsService {
  constructor(
    @InjectRepository(Word) private words: Repository<Word>,
    @InjectRepository(WordProgress) private progress: Repository<WordProgress>,
    private ds: DataSource,
    private decks: DecksService,
    private audio: AudioService,
  ) {}

  async list(userId: string, deckId: string, q: ListWordsQuery) {
    await this.decks.getOwned(userId, deckId);
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const where = q.search
      ? [
          { deckId, termKey: Like(`%${q.search.toLowerCase()}%`) },
          { deckId, meaning: Like(`%${q.search}%`) },
        ]
      : { deckId };
    const [items, total] = await this.words.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async addOne(userId: string, deckId: string, dto: WordInputDto) {
    await this.decks.getOwned(userId, deckId);
    const pos = normalizePos(dto.pos);
    const keys = keysOf(dto.term, pos);
    if (await this.words.findOne({ where: { deckId, ...keys } })) throw new ConflictException('Từ này đã có trong kho');
    const [word] = await this.insertMany(userId, deckId, [{ ...dto, pos: pos ?? undefined }]);
    return word;
  }

  async update(userId: string, id: string, dto: UpdateWordDto) {
    const word = await this.words.findOne({ where: { id, userId } });
    if (!word) throw new NotFoundException('Không tìm thấy từ');
    if (dto.term !== undefined) word.term = dto.term.trim().replace(/\s+/g, ' ');
    if (dto.pos !== undefined) word.pos = normalizePos(dto.pos);
    if (dto.meaning !== undefined) word.meaning = dto.meaning.trim();
    if (dto.example !== undefined) word.example = dto.example.trim() || null;
    Object.assign(word, keysOf(word.term, word.pos));
    if (dto.term !== undefined) word.audioUrl = null; // đổi từ => lấy lại audio
    try {
      const saved = await this.words.save(word);
      if (dto.term !== undefined) this.audio.enrichInBackground([saved.id]);
      return saved;
    } catch (e: any) {
      if (e?.code === 'ER_DUP_ENTRY') throw new ConflictException('Từ này đã có trong kho');
      throw e;
    }
  }

  async remove(userId: string, id: string) {
    const word = await this.words.findOne({ where: { id, userId } });
    if (!word) throw new NotFoundException('Không tìm thấy từ');
    await this.ds.transaction(async (em) => {
      await em.delete(WordProgress, { wordId: id });
      await em.delete(Word, { id });
    });
    return { deleted: true };
  }

  // ---------- Import ----------

  async previewText(userId: string, deckId: string, text: string) {
    await this.decks.getOwned(userId, deckId);
    const { items, errors } = parseVocabText(text);

    const existing = await this.words.find({ where: { deckId }, select: { id: true, termKey: true, posKey: true, meaning: true } });
    const existingMap = new Map(existing.map((w) => [`${w.termKey}|${w.posKey}`, w]));

    const valid: typeof items = [];
    const duplicates: { item: (typeof items)[number]; reason: 'in_db' | 'in_file'; existingMeaning?: string }[] = [];
    const seen = new Set<string>();

    for (const it of items) {
      const { termKey, posKey } = keysOf(it.term, it.pos);
      const key = `${termKey}|${posKey}`;
      if (seen.has(key)) {
        duplicates.push({ item: it, reason: 'in_file' });
      } else if (existingMap.has(key)) {
        duplicates.push({ item: it, reason: 'in_db', existingMeaning: existingMap.get(key)!.meaning });
        seen.add(key);
      } else {
        valid.push(it);
        seen.add(key);
      }
    }
    return {
      summary: { valid: valid.length, duplicates: duplicates.length, errors: errors.length },
      valid,
      duplicates,
      errors,
    };
  }

  async previewDocx(userId: string, deckId: string, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Chưa chọn file');
    if (!/\.docx$/i.test(file.originalname)) throw new BadRequestException('Chỉ hỗ trợ file .docx');
    let text: string;
    try {
      text = (await mammoth.extractRawText({ buffer: file.buffer })).value;
    } catch {
      throw new BadRequestException('Không đọc được file Word (file hỏng hoặc sai định dạng)');
    }
    // mammoth ngăn các đoạn bằng dòng trống => gộp lại để số dòng báo lỗi = số thứ tự đoạn trong file Word
    return this.previewText(userId, deckId, text.replace(/\n\s*\n/g, '\n'));
  }

  async commit(userId: string, deckId: string, dto: ImportCommitDto) {
    await this.decks.getOwned(userId, deckId);

    const existing = await this.words.find({ where: { deckId } });
    const existingMap = new Map(existing.map((w) => [`${w.termKey}|${w.posKey}`, w]));

    const toInsert: WordInputDto[] = [];
    const toUpdate: Word[] = [];
    let skipped = 0;
    const seen = new Set<string>();

    for (const raw of dto.items) {
      const pos = normalizePos(raw.pos);
      const term = raw.term.trim().replace(/\s+/g, ' ');
      const { termKey, posKey } = keysOf(term, pos);
      const key = `${termKey}|${posKey}`;
      if (seen.has(key)) { skipped++; continue; }
      seen.add(key);

      const dup = existingMap.get(key);
      if (!dup) {
        toInsert.push({ term, pos: pos ?? undefined, meaning: raw.meaning.trim(), example: raw.example });
      } else if (dto.duplicatePolicy === 'skip') {
        skipped++;
      } else if (dto.duplicatePolicy === 'overwrite') {
        dup.meaning = raw.meaning.trim();
        if (raw.example) dup.example = raw.example;
        toUpdate.push(dup);
      } else {
        const add = raw.meaning.trim();
        if (!dup.meaning.toLowerCase().includes(add.toLowerCase())) dup.meaning = `${dup.meaning}; ${add}`.slice(0, 500);
        toUpdate.push(dup);
      }
    }

    const inserted = await this.insertMany(userId, deckId, toInsert);
    if (toUpdate.length) await this.words.save(toUpdate);
    return { inserted: inserted.length, updated: toUpdate.length, skipped };
  }

  async exportText(userId: string, deckId: string) {
    await this.decks.getOwned(userId, deckId);
    const all = await this.words.find({ where: { deckId }, order: { createdAt: 'ASC' } });
    return all.map((w) => `${w.term}${w.pos ? ` (${w.pos})` : ''}: ${w.meaning}`).join('\n');
  }

  enrichAudio(userId: string, deckId: string) {
    return this.decks.getOwned(userId, deckId).then(() => this.audio.enrichMissing(deckId));
  }

  // ---------- internal ----------

  /** Tạo word + word_progress (từ mới đến hạn ngay hôm nay) trong 1 transaction. */
  private async insertMany(userId: string, deckId: string, items: WordInputDto[]): Promise<Word[]> {
    if (!items.length) return [];
    const today = todayVN();
    const saved = await this.ds.transaction(async (em) => {
      const entities = items.map((i) => {
        const pos = normalizePos(i.pos);
        const term = i.term.trim().replace(/\s+/g, ' ');
        return em.create(Word, {
          deckId, userId, term, pos,
          ...keysOf(term, pos),
          meaning: i.meaning.trim(),
          example: i.example?.trim() || null,
          audioUrl: null,
        });
      });
      const words = await em.save(Word, entities, { chunk: 200 });
      await em.save(
        WordProgress,
        words.map((w) =>
          em.create(WordProgress, {
            wordId: w.id, deckId, userId, box: 0, nextReviewAt: today,
            correctCount: 0, wrongCount: 0, currentCorrectStreak: 0, lapses: 0, lastReviewedAt: null,
          }),
        ),
        { chunk: 200 },
      );
      return words;
    });
    this.audio.enrichInBackground(saved.map((w) => w.id));
    return saved;
  }
}
