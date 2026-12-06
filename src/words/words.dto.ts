import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export class WordInputDto {
  @IsString() @MinLength(1) @MaxLength(100) term: string;
  @IsOptional() @IsString() @MaxLength(20) pos?: string;
  @IsString() @MinLength(1) @MaxLength(500) meaning: string;
  @IsOptional() @IsString() @MaxLength(1000) example?: string;
}

export class UpdateWordDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) term?: string;
  @IsOptional() @IsString() @MaxLength(20) pos?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(500) meaning?: string;
  @IsOptional() @IsString() @MaxLength(1000) example?: string;
}

export class ImportTextDto {
  @IsString() @MaxLength(200_000) text: string;
}

export class ImportCommitDto {
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => WordInputDto)
  items: WordInputDto[];

  /** skip: bỏ qua từ trùng | overwrite: ghi đè nghĩa | merge: nối thêm nghĩa */
  @IsIn(['skip', 'overwrite', 'merge']) duplicatePolicy: 'skip' | 'overwrite' | 'merge';
}

export class ListWordsQuery {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}
