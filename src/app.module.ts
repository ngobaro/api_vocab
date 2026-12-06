import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { DecksModule } from './decks/decks.module';
import { ALL_ENTITIES } from './entities';
import { StatsModule } from './stats/stats.module';
import { StudyModule } from './study/study.module';
import { WordsModule } from './words/words.module';

@Controller()
class HealthController {
  @Get('health') health() { return { ok: true, time: new Date().toISOString() }; }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 200 }]),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        type: 'mysql' as const,
        host: c.getOrThrow<string>('DB_HOST'),
        port: Number(c.get('DB_PORT') ?? 3306),
        username: c.getOrThrow<string>('DB_USER'),
        password: c.get<string>('DB_PASS') ?? '',
        database: c.getOrThrow<string>('DB_NAME'),
        // TiDB Cloud bắt buộc SSL
        ssl: c.get('DB_SSL') === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
        entities: ALL_ENTITIES,
        synchronize: c.get('DB_SYNC') === 'true',
        timezone: 'Z',
        charset: 'utf8mb4',
      }),
    }),
    AuthModule,
    DecksModule,
    WordsModule,
    StudyModule,
    StatsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
