import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('daily_deck_progress')
@Unique('uq_daily', ['userId', 'deckId', 'day'])
export class DailyDeckProgress {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 36 }) userId: string;
  @Column({ type: 'varchar', length: 36 }) deckId: string;
  @Column({ type: 'date' }) day: string;
  /** Lượt học hiện tại của kho trong ngày (bấm "Học lại" thì +1) */
  @Column({ type: 'int', default: 1 }) passNo: number;
  @Column({ type: 'int', default: 0 }) plannedCount: number;
  /** (cũ, không còn dùng) tiến độ nay tính theo từng kiểu từ review_logs */
  @Column({ type: 'int', default: 0 }) answeredCount: number;
  @Column({ type: 'int', default: 0 }) correctCount: number;
  @Column({ type: 'int', default: 0 }) wrongCount: number;
}
