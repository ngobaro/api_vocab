import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Deck, Word, WordProgress } from '../entities';
import { DecksController } from './decks.controller';
import { DecksService } from './decks.service';
import { ProgressService } from './progress.service';

@Module({
  imports: [TypeOrmModule.forFeature([Deck, Word, WordProgress])],
  controllers: [DecksController],
  providers: [DecksService, ProgressService],
  exports: [DecksService, ProgressService],
})
export class DecksModule {}
