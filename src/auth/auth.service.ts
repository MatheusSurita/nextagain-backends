import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, SignupDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || !(await bcrypt.compare(password, user.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const payload = { email: user.email, sub: user.id };
    return {
      access_token: this.jwtService.sign(payload),
      userId: user.id,
      isTrialUser: user.trialVersion,
    };
  }
  async signup(signupDto: SignupDto) {
    const {
      email,
      password,
      name,
      phone,
      pricePaid,
      bronze,
      gold,
      platinum,
      silver,
    } = signupDto;

    // Verifica se o email já está em uso
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existingUser) {
      throw new ConflictException('Email is already in use');
    }

    // Criptografa a senha antes de salvar
    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await this.prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name,
        phone,
        pricePaid,
        roleId: 'cl9lzkpmp0000j8u6vre6lrne',
        gold,
        silver,
        platinum,
        bronze,
        trialVersion: true,
      },
    });

    const payload = { email: user.email, sub: user.id };
    console.log('payload', payload);
    return {
      access_token: this.jwtService.sign(payload),
      userId: user.id,
      isTrialUser: user.trialVersion,
    };
  }
}
