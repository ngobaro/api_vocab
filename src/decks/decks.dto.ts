import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export const MODES = ['choose', 'listen', 'type', 'mixed'] as const;

export class CreateDeckDto {
  @IsString() @MinLength(1) @MaxLength(80) name: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsInt() @Min(1) @Max(200) newPerDay?: number;
  @IsOptional() @IsInt() @Min(1) @Max(500) reviewPerDay?: number;
  @IsOptional() @IsIn(MODES as unknown as string[]) defaultMode?: string;
}

export class UpdateDeckDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) name?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsInt() @Min(1) @Max(200) newPerDay?: number;
  @IsOptional() @IsInt() @Min(1) @Max(500) reviewPerDay?: number;
  @IsOptional() @IsIn(MODES as unknown as string[]) defaultMode?: string;
}
