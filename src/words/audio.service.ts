import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Word } from '../entities';

/**
 * Lấy link phát âm từ Free Dictionary API (miễn phí, không cần key) và lưu vào words.audioUrl.
 * Chạy nền, tuần tự có delay để không bị giới hạn tốc độ. Không có audio => frontend dùng speechSynthesis.
 */
@Injectable()
export class AudioService {
  private log = new Logger(AudioService.name);

  constructor(@InjectRepository(Word) private words: Repository<Word>) {}

  enrichInBackground(wordIds: string[]) {
    if (!wordIds.length || process.env.DISABLE_AUDIO === 'true') return; // DISABLE_AUDIO=true dùng khi chạy test
    void this.run(wordIds).catch((e) => this.log.warn(`enrich failed: ${e?.message}`));
  }

  async enrichMissing(deckId: string, limit = 100) {
    const missing = await this.words.find({ where: { deckId, audioUrl: IsNull() }, select: { id: true }, take: limit });
    this.enrichInBackground(missing.map((w) => w.id));
    return { queued: missing.length };
  }

  private async run(ids: string[]) {
    const words = await this.words.find({ where: { id: In(ids) } });
    for (const w of words) {
      const url = await this.lookup(w.term);
      if (url) await this.words.update(w.id, { audioUrl: url });
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  private async lookup(term: string): Promise<string | null> {
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(term)}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const data: any[] = await res.json();
      const audios: string[] = data
        .flatMap((e) => e.phonetics ?? [])
        .map((p: any) => p.audio)
        .filter((a: string) => typeof a === 'string' && a.startsWith('http'));
      return audios.find((a) => a.includes('-us')) ?? audios[0] ?? null;
    } catch {
      return null;
    }
  }
}
