import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user';
import { CreateDeckDto, UpdateDeckDto } from './decks.dto';
import { DecksService } from './decks.service';

@UseGuards(JwtAuthGuard)
@Controller('decks')
export class DecksController {
  constructor(private decks: DecksService) {}

  @Get() list(@CurrentUser() u: string) { return this.decks.list(u); }
  @Post() create(@CurrentUser() u: string, @Body() dto: CreateDeckDto) { return this.decks.create(u, dto); }
  @Patch(':id') update(@CurrentUser() u: string, @Param('id') id: string, @Body() dto: UpdateDeckDto) { return this.decks.update(u, id, dto); }
  @Delete(':id') remove(@CurrentUser() u: string, @Param('id') id: string) { return this.decks.remove(u, id); }
}
