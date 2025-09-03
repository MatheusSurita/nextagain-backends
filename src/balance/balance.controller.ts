import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { BalanceService } from './balance.service';
import { CreateBalanceDto } from './dto/create-balance.dto';

@Controller('balance')
export class BalanceController {
  constructor(private readonly balanceService: BalanceService) {}

  @Post()
  async createOrUpdate(@Body() createBalanceDto: CreateBalanceDto) {
    console.log('Received POST request with body:', createBalanceDto);
    return this.balanceService.createOrUpdate(createBalanceDto);
  }

  @Get(':userId')
  async getBalancesByUser(@Param('userId') userId: string) {
    console.log('Received GET request for userId:', userId);
    return this.balanceService.getBalancesByUser(userId);
  }

  @Get('history/:userId')
  async getBalanceHistory(@Param('userId') userId: string) {
    return this.balanceService.getBalanceHistory(userId);
  }
}
