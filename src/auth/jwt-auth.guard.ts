import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private config: ConfigService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Chưa đăng nhập');
    try {
      const payload = this.jwt.verify(header.slice(7), { secret: this.config.getOrThrow('JWT_SECRET') });
      if (payload.type !== 'access') throw new Error('bad token type');
      req.user = { id: payload.sub };
      return true;
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập hết hạn');
    }
  }
}
