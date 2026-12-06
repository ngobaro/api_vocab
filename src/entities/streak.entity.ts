import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('streaks')
export class Streak {
  @PrimaryColumn({ type: 'varchar', length: 36 }) userId: string;
  @Column({ type: 'int', default: 0 }) currentStreak: number;
  @Column({ type: 'int', default: 0 }) longestStreak: number;
  @Column({ type: 'date', nullable: true }) lastStudyDate: string | null;
}

@Entity('streak_days')
export class StreakDay {
  @PrimaryColumn({ type: 'varchar', length: 36 }) userId: string;
  @PrimaryColumn({ type: 'date' }) day: string;
  @Column({ type: 'int', default: 0 }) answersCount: number;
}
