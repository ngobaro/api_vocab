import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { Word } from './word.entity';

@Entity('word_progress')
@Index(['deckId', 'nextReviewAt'])
export class WordProgress {
  @PrimaryColumn({ type: 'varchar', length: 36 }) wordId: string;
  @Column({ type: 'varchar', length: 36 }) deckId: string;
  @Index() @Column({ type: 'varchar', length: 36 }) userId: string;
  /** 0 = từ mới, 1..6 = mức nhớ */
  @Column({ type: 'int', default: 0 }) box: number;
  @Column({ type: 'date' }) nextReviewAt: string;
  @Column({ type: 'int', default: 0 }) correctCount: number;
  @Column({ type: 'int', default: 0 }) wrongCount: number;
  @Column({ type: 'int', default: 0 }) currentCorrectStreak: number;
  @Column({ type: 'int', default: 0 }) lapses: number;
  @Column({ type: 'datetime', nullable: true }) lastReviewedAt: Date | null;

  /** chỉ dùng khi join (innerJoinAndMapOne), không phải cột */
  word?: Word;
}
