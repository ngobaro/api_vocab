import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { todayVN } from '../common/date.util';
import { Deck, Word, WordProgress } from '../entities';
import { ProgressService } from './progress.service';
import { CreateDeckDto, UpdateDeckDto } from './decks.dto';

@Injectable()
export class DecksService {
  constructor(
    @InjectRepository(Deck) private decks: Repository<Deck>,
    @InjectRepository(Word) private words: Repository<Word>,
    @InjectRepository(WordProgress) private progress: Repository<WordProgress>,
    private progressSvc: ProgressService,
  ) {}

  async getOwned(userId: string, deckId: string): Promise<Deck> {
    const deck = await this.decks.findOne({ where: { id: deckId, userId } });
    if (!deck) throw new NotFoundException('Không tìm thấy kho học');
    return deck;
  }

  async list(userId: string) {
    const todayStr = todayVN();
    const decks = await this.decks.find({ where: { userId }, order: { createdAt: 'ASC' } });
    return Promise.all(
      decks.map(async (d) => {
        const [wordCount, dueCount, today] = await Promise.all([
          this.words.count({ where: { deckId: d.id } }),
          this.progress.count({ where: { deckId: d.id, nextReviewAt: LessThanOrEqual(todayStr) } }),
          this.progressSvc.view(userId, d.id, todayStr),
        ]);
        return { ...d, wordCount, dueCount, today };
      }),
    );
  }

  create(userId: string, dto: CreateDeckDto) {
    return this.decks.save(
      this.decks.create({
        userId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        newPerDay: dto.newPerDay ?? 20,
        reviewPerDay: dto.reviewPerDay ?? 100,
        defaultMode: dto.defaultMode ?? 'mixed',
      }),
    );
  }

  async update(userId: string, id: string, dto: UpdateDeckDto) {
    const deck = await this.getOwned(userId, id);
    Object.assign(deck, {
      ...dto,
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
    });
    return this.decks.save(deck);
  }

  async remove(userId: string, id: string) {
    const deck = await this.getOwned(userId, id);
    await this.decks.softRemove(deck);
    return { deleted: true };
  }
}
