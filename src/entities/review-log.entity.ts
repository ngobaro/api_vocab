import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('review_logs')
@Index(['userId', 'deckId', 'day'])
export class ReviewLog {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 36 }) sessionId: string;
  @Index() @Column({ type: 'varchar', length: 36 }) wordId: string;
  @Column({ type: 'varchar', length: 36 }) userId: string;
  @Column({ type: 'varchar', length: 36 }) deckId: string;
  @Column({ type: 'date' }) day: string;
  @Column({ type: 'varchar', length: 10 }) mode: string;
  /** Lượt học trong ngày: 1 = theo lịch, >= 2 = "học lại" */
  @Column({ type: 'int', default: 1 }) passNo: number;
  @Column({ type: 'boolean' }) isCorrect: boolean;
  @Column({ type: 'varchar', length: 500, default: '' }) userAnswer: string;
  @Column({ type: 'int', default: 0 }) responseMs: number;
  @Column({ type: 'int' }) boxBefore: number;
  @Column({ type: 'int' }) boxAfter: number;
  @CreateDateColumn() answeredAt: Date;
}
