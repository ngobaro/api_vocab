import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user';
import { StatsService } from './stats.service';

@UseGuards(JwtAuthGuard)
@Controller('stats')
export class StatsController {
  constructor(private stats: StatsService) {}

  @Get('overview') overview(@CurrentUser() u: string) { return this.stats.overview(u); }
  @Get('decks/:id') deck(@CurrentUser() u: string, @Param('id') id: string) { return this.stats.deck(u, id); }
  @Get('heatmap') heatmap(@CurrentUser() u: string, @Query('from') from?: string, @Query('to') to?: string) { return this.stats.heatmap(u, from, to); }
}
