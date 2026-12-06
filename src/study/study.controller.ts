import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user';
import { AnswerDto, StartSessionDto } from './study.dto';
import { StudyService } from './study.service';

@UseGuards(JwtAuthGuard)
@Controller('study')
export class StudyController {
  constructor(private study: StudyService) {}

  @Post('sessions') start(@CurrentUser() u: string, @Body() dto: StartSessionDto) { return this.study.start(u, dto); }
  @Post('answer') answer(@CurrentUser() u: string, @Body() dto: AnswerDto) { return this.study.answer(u, dto); }
  @Post('sessions/:id/finish') finish(@CurrentUser() u: string, @Param('id') id: string) { return this.study.finish(u, id); }
}
