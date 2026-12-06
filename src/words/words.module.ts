import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DecksModule } from '../decks/decks.module';
import { Word, WordProgress } from '../entities';
import { AudioService } from './audio.service';
import { WordsController } from './words.controller';
import { WordsService } from './words.service';

@Module({
  imports: [TypeOrmModule.forFeature([Word, WordProgress]), DecksModule],
  controllers: [WordsController],
  providers: [WordsService, AudioService],
})
export class WordsModule {}
