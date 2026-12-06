import { Body, Controller, Delete, Get, Header, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user';
import { ImportCommitDto, ImportTextDto, ListWordsQuery, UpdateWordDto, WordInputDto } from './words.dto';
import { WordsService } from './words.service';

@UseGuards(JwtAuthGuard)
@Controller()
export class WordsController {
  constructor(private words: WordsService) {}

  @Get('decks/:deckId/words')
  list(@CurrentUser() u: string, @Param('deckId') deckId: string, @Query() q: ListWordsQuery) {
    return this.words.list(u, deckId, q);
  }

  @Post('decks/:deckId/words')
  add(@CurrentUser() u: string, @Param('deckId') deckId: string, @Body() dto: WordInputDto) {
    return this.words.addOne(u, deckId, dto);
  }

  @Post('decks/:deckId/words/import-text')
  importText(@CurrentUser() u: string, @Param('deckId') deckId: string, @Body() dto: ImportTextDto) {
    return this.words.previewText(u, deckId, dto.text);
  }

  @Post('decks/:deckId/words/import-file')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  importFile(@CurrentUser() u: string, @Param('deckId') deckId: string, @UploadedFile() file?: Express.Multer.File) {
    return this.words.previewDocx(u, deckId, file);
  }

  @Post('decks/:deckId/words/import-commit')
  commit(@CurrentUser() u: string, @Param('deckId') deckId: string, @Body() dto: ImportCommitDto) {
    return this.words.commit(u, deckId, dto);
  }

  @Get('decks/:deckId/export')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  exportText(@CurrentUser() u: string, @Param('deckId') deckId: string) {
    return this.words.exportText(u, deckId);
  }

  @Post('decks/:deckId/words/enrich-audio')
  enrich(@CurrentUser() u: string, @Param('deckId') deckId: string) {
    return this.words.enrichAudio(u, deckId);
  }

  @Patch('words/:id')
  update(@CurrentUser() u: string, @Param('id') id: string, @Body() dto: UpdateWordDto) {
    return this.words.update(u, id, dto);
  }

  @Delete('words/:id')
  remove(@CurrentUser() u: string, @Param('id') id: string) {
    return this.words.remove(u, id);
  }
}
