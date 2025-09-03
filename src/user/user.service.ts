import { Injectable, NotFoundException } from '@nestjs/common';
import { User } from '@prisma/client';
import { DbService } from 'src/db/db.service';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UserService {
  constructor(private readonly prisma: DbService) {}

  public async getUser(id: string): Promise<User & { level: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id },
    });

    if (!user) {
      throw new Error('User not found');
    }

    let level = 'default';

    if (user.platinum === 1) {
      level = 'platinum';
    } else if (user.gold === 1) {
      level = 'gold';
    } else if (user.silver === 1) {
      level = 'silver';
    } else if (user.bronze === 1) {
      level = 'bronze';
    } else if (
      user.platinum === 0 &&
      user.gold === 0 &&
      user.silver === 0 &&
      user.bronze === 0
    ) {
      level = 'platinum';
    }

    return { ...user, level };
  }

  public async updateUser(
    id: string,
    updateUserDto: UpdateUserDto,
  ): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: updateUserDto,
    });
  }

  public async changePassword(id: string, newPassword: string): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: { password: newPassword },
    });
  }

  public async getDolarForUser(email: string): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { dolarValue: true },
    });

    return user?.dolarValue ?? 5;
  }

  public async deleteUser(id: string): Promise<User> {
    const user = await this.prisma.user.findUnique({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.prisma.user.delete({
      where: { id },
    });
  }
}
