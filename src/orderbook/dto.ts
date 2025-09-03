import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class GetPaginatedDto {
  @IsArray()
  @IsString({ each: true })
  buyExchanges: string[];

  @IsArray()
  @IsString({ each: true })
  sellExchanges: string[];

  @IsEmail()
  @IsOptional()
  email?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;

  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  cursor?: number;

  @IsBoolean()
  @IsOptional()
  isChecked?: boolean;

  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  dollarValue?: number;

  @IsBoolean()
  @IsOptional()
  isFutures?: boolean;
}

export interface OrderbookOperation {
  price: number;
  amount: number;
  sumVolume: number;
}

export interface Orderbook {
  bids: OrderbookOperation[];
  asks: OrderbookOperation[];
}

export interface ArbitrageOpportunity {
  coin: string;
  coinImage?: string;
  ticker: string;
  lowestAsk: {
    exchange: string;
    price: number;
    amount: number;
    isUSD: boolean;
    image_url?: string;
    orderbook: Orderbook;
  };
  highestBid: {
    exchange: string;
    price: number;
    amount: number;
    isUSD: boolean;
    image_url?: string;
    orderbook: Orderbook;
  };
  tax: number;
  fee: number;
  spread: number;
}

export interface Exchange {
  name: string;
  bid: {
    price: number;
    amount: number;
  };
  ask: {
    price: number;
    amount: number;
  };
  image_url?: string;
  isUSD: boolean;
}

export interface FilteredOrderbook {
  exchange: string;
  price: number;
  amount: number;
  isUSD: boolean;
  image_url?: string;
  orderbook: Orderbook;
}
