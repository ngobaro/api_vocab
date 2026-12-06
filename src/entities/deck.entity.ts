import { Column, CreateDateColumn, DeleteDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('decks')
export class Deck {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ type: 'varchar', length: 36 }) userId: string;
  @Column({ type: 'varchar', length: 80 }) name: string;
  @Column({ type: 'text', nullable: true }) description: string | null;
  @Column({ type: 'int', default: 20 }) newPerDay: number;
  @Column({ type: 'int', default: 100 }) reviewPerDay: number;
  /** choose | listen | type | mixed */
  @Column({ type: 'varchar', length: 10, default: 'mixed' }) defaultMode: string;
  @DeleteDateColumn() deletedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
}
