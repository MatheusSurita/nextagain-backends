import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
} from 'class-validator';
export class LoginDto {
  email: string;
  password: string;
}
export class SignupDto {
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsNumber()
  pricePaid?: number;

  @IsOptional()
  @IsNumber()
  bronze?: number;

  @IsOptional()
  @IsNumber()
  silver?: number;

  @IsOptional()
  @IsNumber()
  gold?: number;

  @IsOptional()
  @IsNumber()
  platinum?: number;
}
