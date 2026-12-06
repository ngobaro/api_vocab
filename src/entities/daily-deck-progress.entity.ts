import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('daily_deck_progress')
@Unique('uq_daily', ['userId', 'deckId', 'day'])
export class DailyDeckProgress {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 36 }) userId: string;
  @Column({ type: 'varchar', length: 36 }) deckId: string;
  @Column({ type: 'date' }) day: string;
  @Column({ type: 'int', default: 0 }) plannedCount: number;
  /** số từ khác nhau đã được trả lời trong ngày */
  @Column({ type: 'int', default: 0 }) answeredCount: number;
  @Column({ type: 'int', default: 0 }) correctCount: number;
  @Column({ type: 'int', default: 0 }) wrongCount: number;
}
