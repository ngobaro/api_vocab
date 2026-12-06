import { IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class RegisterDto {
  @IsString() phone: string;
  @IsString() @Length(8, 12, { message: 'Mật khẩu phải từ 8 đến 12 ký tự' }) password: string;
  @IsOptional() @IsString() @MaxLength(60) displayName?: string;
}

export class LoginDto {
  @IsString() phone: string;
  @IsString() @Length(1, 100) password: string;
}

export class RefreshDto {
  @IsString() refreshToken: string;
}
