import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MovementController } from './movement.controller';
import { MovementService } from './movement.service';
import { MovementGateway } from './movement.gateway';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [MovementController],
  providers: [MovementService, PrismaService, MovementGateway], // Adicione PrismaService se estiver usando Prisma
  exports: [MovementService, MovementGateway],
})
export class MovementModule {}
