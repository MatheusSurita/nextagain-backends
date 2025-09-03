import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Put,
} from '@nestjs/common';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserService } from './user.service';

@Controller('user')
export class UserController {
  private readonly logger = new Logger(UserController.name);

  constructor(private readonly userService: UserService) {}

  @Get(':id')
  async getUser(@Param('id') id: string) {
    this.logger.log(`Fetching user with id: ${id}`);
    return this.userService.getUser(id);
  }

  @Put(':id')
  async updateUser(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    this.logger.log(`Updating user with id: ${id}`);
    return this.userService.updateUser(id, updateUserDto);
  }

  @Put(':id/password')
  async changePassword(
    @Param('id') id: string,
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    if (changePasswordDto.newPassword !== changePasswordDto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }
    this.logger.log(`Changing password for user with id: ${id}`);
    return this.userService.changePassword(id, changePasswordDto.newPassword);
  }

  @Delete(':id')
  async deleteUser(@Param('id') id: string) {
    this.logger.log(`Deleting user with id: ${id}`);
    await this.userService.deleteUser(id);
    return {
      message: 'User deleted successfully',
    };
  }
}
