import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class StartSessionDto {
  /** Khảo 1 kho (giữ để tương thích) */
  @IsOptional() @IsUUID() deckId?: string;
  /** Khảo nhiều kho cùng lúc */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID('all', { each: true }) deckIds?: string[];
  /** Khảo TẤT CẢ kho của user */
  @IsOptional() @IsBoolean() allDecks?: boolean;
  /** true = "Học lại": bắt đầu lượt học mới (tiến độ từng kiểu tính lại từ 0; không ảnh hưởng lịch ôn dài hạn) */
  @IsOptional() @IsBoolean() restart?: boolean;
  /** Các kiểu khảo được chọn. Mỗi từ sẽ được hỏi lần lượt qua từng kiểu (chọn thẻ -> nghe -> gõ). Bỏ trống = cả 3 kiểu. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @IsIn(['choose', 'listen', 'type'], { each: true }) modes?: ('choose' | 'listen' | 'type')[];
  /** Tương thích bản cũ: 'mixed' = cả 3 kiểu */
  @IsOptional() @IsIn(['choose', 'listen', 'type', 'mixed']) mode?: 'choose' | 'listen' | 'type' | 'mixed';
}

export class AnswerDto {
  @IsUUID() sessionId: string;
  @IsUUID() wordId: string;
  @IsIn(['choose', 'listen', 'type']) mode: 'choose' | 'listen' | 'type';
  @IsString() @MaxLength(500) answer: string;
  @IsOptional() @IsInt() @Min(0) @Max(600000) responseMs?: number;
  /** false = vòng chưa phải cuối của từ này: trả lời đúng chỉ được ghi nhận, chưa lên mức nhớ. Mặc định true. */
  @IsOptional() @IsBoolean() finalRound?: boolean;
}
