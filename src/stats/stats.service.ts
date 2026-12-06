import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { addDays, todayVN } from '../common/date.util';
import { DecksService } from '../decks/decks.service';
import { ReviewLog, StreakDay, WordProgress } from '../entities';
import { StreakService } from './streak.service';

@Injectable()
export class StatsService {
  constructor(
    @InjectRepository(ReviewLog) private logs: Repository<ReviewLog>,
    @InjectRepository(WordProgress) private progress: Repository<WordProgress>,
    @InjectRepository(StreakDay) private days: Repository<StreakDay>,
    private streak: StreakService,
    private decks: DecksService,
  ) {}

  async overview(userId: string) {
    const today = todayVN();
    const [streak, todayRow, decks] = await Promise.all([
      this.streak.get(userId),
      this.days.findOne({ where: { userId, day: today } }),
      this.decks.list(userId),
    ]);
    return {
      streak,
      todayAnswers: todayRow?.answersCount ?? 0,
      decks: decks.map((d) => ({ id: d.id, name: d.name, wordCount: d.wordCount, dueCount: d.dueCount, today: d.today })),
    };
  }

  async deck(userId: string, deckId: string) {
    await this.decks.getOwned(userId, deckId);
    const today = todayVN();

    const boxRows: { box: number; n: string }[] = await this.progress
      .createQueryBuilder('p')
      .select('p.box', 'box').addSelect('COUNT(*)', 'n')
      .where('p.deckId = :deckId', { deckId }).groupBy('p.box').getRawMany();
    const byBox = boxRows.reduce((acc, r) => ((acc[r.box] = Number(r.n)), acc), {} as Record<number, number>);
    const sum = (from: number, to: number) => Object.entries(byBox).filter(([b]) => +b >= from && +b <= to).reduce((s, [, n]) => s + n, 0);

    const weak = await this.progress
      .createQueryBuilder('p')
      .innerJoinAndMapOne('p.word', 'words', 'w', 'w.id = p.wordId')
      .where('p.deckId = :deckId AND p.wrongCount > 0', { deckId })
      .orderBy('p.wrongCount', 'DESC').addOrderBy('p.lapses', 'DESC').limit(10).getMany();

    const retention = async (daysBack: number) => {
      const from = addDays(today, -(daysBack - 1));
      const r = await this.logs
        .createQueryBuilder('l')
        .select('COUNT(*)', 'total').addSelect('SUM(l.isCorrect)', 'correct')
        .where('l.userId = :userId AND l.deckId = :deckId AND l.day >= :from', { userId, deckId, from })
        .getRawOne();
      const total = Number(r?.total ?? 0);
      return { total, rate: total ? Number(r.correct ?? 0) / total : null };
    };

    return {
      levels: { new: sum(0, 0), learning: sum(1, 3), mastered: sum(4, 6) },
      byBox,
      weakWords: weak.map((p) => ({
        wordId: p.wordId, term: p.word?.term, meaning: p.word?.meaning,
        wrongCount: p.wrongCount, correctCount: p.correctCount, lapses: p.lapses, box: p.box,
      })),
      retention: { last7: await retention(7), last30: await retention(30) },
    };
  }

  heatmap(userId: string, from?: string, to?: string) {
    const end = to ?? todayVN();
    const start = from ?? addDays(end, -364);
    return this.streak.heatmap(userId, start, end).then((rows) => rows.map((r) => ({ day: r.day, answers: r.answersCount })));
  }
}
