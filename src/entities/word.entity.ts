import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('words')
@Unique('uq_word_deck_term_pos', ['deckId', 'termKey', 'posKey'])
export class Word {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ type: 'varchar', length: 36 }) deckId: string;
  @Index() @Column({ type: 'varchar', length: 36 }) userId: string;
  @Column({ type: 'varchar', length: 100 }) term: string;
  /** term đã chuẩn hóa (chữ thường) - dùng cho unique + chấm bài */
  @Column({ type: 'varchar', length: 100 }) termKey: string;
  @Column({ type: 'varchar', length: 20, nullable: true }) pos: string | null;
  @Column({ type: 'varchar', length: 20, default: '' }) posKey: string;
  @Column({ type: 'varchar', length: 500 }) meaning: string;
  @Column({ type: 'text', nullable: true }) example: string | null;
  @Column({ type: 'varchar', length: 500, nullable: true }) audioUrl: string | null;
  @CreateDateColumn() createdAt: Date;
}
