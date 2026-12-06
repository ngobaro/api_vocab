import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class StartSessionDto {
  @IsUUID() deckId: string;
  @IsIn(['choose', 'listen', 'type', 'mixed']) mode: 'choose' | 'listen' | 'type' | 'mixed';
}

export class AnswerDto {
  @IsUUID() sessionId: string;
  @IsUUID() wordId: string;
  @IsIn(['choose', 'listen', 'type']) mode: 'choose' | 'listen' | 'type';
  @IsString() @MaxLength(500) answer: string;
  @IsOptional() @IsInt() @Min(0) @Max(600000) responseMs?: number;
}
