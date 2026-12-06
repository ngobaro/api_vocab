import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { diffDays, todayVN } from '../common/date.util';
import { Streak, StreakDay } from '../entities';

@Injectable()
export class StreakService {
  private minAnswers: number;

  constructor(
    @InjectRepository(Streak) private streaks: Repository<Streak>,
    @InjectRepository(StreakDay) private days: Repository<StreakDay>,
    config: ConfigService,
  ) {
    this.minAnswers = Number(config.get('STREAK_MIN_ANSWERS') ?? 1);
  }

  /** Gọi trong transaction mỗi khi user trả lời 1 câu. */
  async recordAnswer(em: EntityManager, userId: string, today: string) {
    let sd = await em.findOne(StreakDay, { where: { userId, day: today } });
    if (!sd) sd = em.create(StreakDay, { userId, day: today, answersCount: 0 });
    sd.answersCount += 1;
    await em.save(sd);

    let st = await em.findOne(Streak, { where: { userId } });
    if (!st) st = em.create(Streak, { userId, currentStreak: 0, longestStreak: 0, lastStudyDate: null });

    if (sd.answersCount >= this.minAnswers && st.lastStudyDate !== today) {
      st.currentStreak = st.lastStudyDate && diffDays(today, st.lastStudyDate) === 1 ? st.currentStreak + 1 : 1;
      st.longestStreak = Math.max(st.longestStreak, st.currentStreak);
      st.lastStudyDate = today;
      await em.save(st);
    }
    return this.view(st, today);
  }

  async get(userId: string) {
    const today = todayVN();
    const st = await this.streaks.findOne({ where: { userId } });
    return this.view(st, today);
  }

  heatmap(userId: string, from: string, to: string) {
    return this.days
      .createQueryBuilder('d')
      .where('d.userId = :userId AND d.day >= :from AND d.day <= :to', { userId, from, to })
      .orderBy('d.day', 'ASC')
      .getMany();
  }

  /** Chuỗi hiển thị = 0 nếu đã bỏ lỡ từ hôm qua trở về trước. */
  private view(st: Streak | null, today: string) {
    if (!st || !st.lastStudyDate) return { current: 0, longest: st?.longestStreak ?? 0, studiedToday: false };
    const gap = diffDays(today, st.lastStudyDate);
    return {
      current: gap <= 1 ? st.currentStreak : 0,
      longest: st.longestStreak,
      studiedToday: gap === 0,
    };
  }
}
