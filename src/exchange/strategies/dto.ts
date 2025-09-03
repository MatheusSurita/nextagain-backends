import { Orderbook } from 'src/orderbook/dto';

export interface ArbitrageOpportunitiesResponse {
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

export interface Ticker {
  symbol: string;
  price: string;
}

export interface ExchangeStrategy {
  formatPair(
    baseToken: string,
    destinationToken: string,
    isFanToken?: boolean,
  ): string;
  fetchOrderbook(
    pair: string,
    isFanToken?: boolean,
  ): Promise<ArbitrageOpportunitiesResponse>;
  convertOrderbook(
    pair: string,
    isFanToken?: boolean,
  ): Orderbook | Promise<Orderbook>;
}
