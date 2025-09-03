import { Module } from '@nestjs/common';
import { DollarService } from './dollar.service';

@Module({
  providers: [DollarService],
  exports: [DollarService],
})
export class DollarModule {}
