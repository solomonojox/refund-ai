import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { Model } from 'mongoose';
import { User } from '../database/schemas/user.schema';

@Injectable()
export class AuthService {
  constructor(@InjectModel(User.name) private users: Model<User>, private jwt: JwtService) {}

  async login(email: string, password: string) {
    const user = await this.users.findOne({ email: email.trim().toLowerCase() }).lean();
    // Same error for unknown user and wrong password (no account enumeration).
    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    if (!user || !ok) throw new UnauthorizedException('Invalid credentials');
    const accessToken = await this.jwt.signAsync({ sub: String(user._id), email: user.email, role: user.role });
    return { accessToken, email: user.email, expiresIn: '8h' };
  }
}
