import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CreateMovementDto } from './dto/create-movement.dto';
import { MovementService } from './movement.service';

@Controller('movements')
export class MovementController {
  constructor(private readonly movementService: MovementService) {}

  @Post()
  create(@Body() createMovementDto: CreateMovementDto) {
    return this.movementService.create(createMovementDto);
  }

  @Get()
  findAll(@Query('userId') userId: string) {
    return this.movementService.findAllByUser(userId);
  }

  @Get('recent')
  findRecent(@Query('userId') userId: string) {
    return this.movementService.findRecentByUser(userId);
  }
}
