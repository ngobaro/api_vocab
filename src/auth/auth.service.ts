import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { normalizePhone } from '../common/phone.util';
import { Streak, User } from '../entities';
import { LoginDto, RegisterDto } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Streak) private streaks: Repository<Streak>,
    private jwt: JwtService,
    private config: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new BadRequestException('Số điện thoại không hợp lệ');
    if (await this.users.findOne({ where: { phone } })) throw new ConflictException('Số điện thoại đã được đăng ký');
    const user = await this.users.save(
      this.users.create({
        phone,
        passwordHash: await bcrypt.hash(dto.password, 10),
        displayName: dto.displayName?.trim() || null,
      }),
    );
    await this.streaks.save(this.streaks.create({ userId: user.id, currentStreak: 0, longestStreak: 0, lastStudyDate: null }));
    return this.issue(user);
  }

  async login(dto: LoginDto) {
    const phone = normalizePhone(dto.phone);
    const user = phone ? await this.users.findOne({ where: { phone } }) : null;
    const ok = user ? await bcrypt.compare(dto.password, user.passwordHash) : false;
    if (!user || !ok) throw new UnauthorizedException('Sai số điện thoại hoặc mật khẩu');
    return this.issue(user);
  }

  async refresh(refreshToken: string) {
    try {
      const p = this.jwt.verify(refreshToken, { secret: this.config.getOrThrow('JWT_REFRESH_SECRET') });
      if (p.type !== 'refresh') throw new Error();
      const user = await this.users.findOne({ where: { id: p.sub } });
      if (!user) throw new Error();
      return this.issue(user);
    } catch {
      throw new UnauthorizedException('Refresh token không hợp lệ');
    }
  }

  async me(userId: string) {
    const u = await this.users.findOneOrFail({ where: { id: userId } });
    return this.publicUser(u);
  }

  private publicUser(u: User) {
    return { id: u.id, phone: u.phone, displayName: u.displayName };
  }

  private issue(user: User) {
    const accessToken = this.jwt.sign(
      { sub: user.id, type: 'access' },
      { secret: this.config.getOrThrow('JWT_SECRET'), expiresIn: '15m' },
    );
    const refreshToken = this.jwt.sign(
      { sub: user.id, type: 'refresh' },
      { secret: this.config.getOrThrow('JWT_REFRESH_SECRET'), expiresIn: '30d' },
    );
    return { user: this.publicUser(user), accessToken, refreshToken };
  }
}
