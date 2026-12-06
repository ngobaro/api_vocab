import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DecksModule } from '../decks/decks.module';
import { ReviewLog, Streak, StreakDay, WordProgress } from '../entities';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';
import { StreakService } from './streak.service';

@Module({
  imports: [TypeOrmModule.forFeature([ReviewLog, Streak, StreakDay, WordProgress]), DecksModule],
  controllers: [StatsController],
  providers: [StatsService, StreakService],
  exports: [StreakService],
})
export class StatsModule {}
