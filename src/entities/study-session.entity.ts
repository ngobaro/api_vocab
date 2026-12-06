import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('study_sessions')
export class StudySession {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ type: 'varchar', length: 36 }) userId: string;
  @Column({ type: 'varchar', length: 36 }) deckId: string;
  @Column({ type: 'varchar', length: 10 }) mode: string;
  /** in_progress | completed | abandoned */
  @Column({ type: 'varchar', length: 15, default: 'in_progress' }) status: string;
  @CreateDateColumn() startedAt: Date;
  @Column({ type: 'datetime', nullable: true }) lastActivityAt: Date | null;
  @Column({ type: 'datetime', nullable: true }) endedAt: Date | null;
}
