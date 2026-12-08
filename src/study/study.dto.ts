import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class StartSessionDto {
  /** Khảo 1 kho (giữ để tương thích) */
  @IsOptional() @IsUUID() deckId?: string;
  /** Khảo nhiều kho cùng lúc */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID('all', { each: true }) deckIds?: string[];
  /** Khảo TẤT CẢ kho của user */
  @IsOptional() @IsBoolean() allDecks?: boolean;
  @IsIn(['choose', 'listen', 'type', 'mixed']) mode: 'choose' | 'listen' | 'type' | 'mixed';
}

export class AnswerDto {
  @IsUUID() sessionId: string;
  @IsUUID() wordId: string;
  @IsIn(['choose', 'listen', 'type']) mode: 'choose' | 'listen' | 'type';
  @IsString() @MaxLength(500) answer: string;
  @IsOptional() @IsInt() @Min(0) @Max(600000) responseMs?: number;
}
