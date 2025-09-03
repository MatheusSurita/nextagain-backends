import { ArbitrageOpportunitiesResponse, ExchangeStrategy } from './dto';

export class OrderbookContext {
  private strategy: ExchangeStrategy;

  constructor(strategy: ExchangeStrategy) {
    this.strategy = strategy;
  }

  public setStrategy(strategy: ExchangeStrategy) {
    this.strategy = strategy;
  }

  public async fetchOrderbook(
    baseToken: string,
    destinationToken: string,
  ): Promise<ArbitrageOpportunitiesResponse> {
    const pair = this.strategy.formatPair(baseToken, destinationToken);
    return await this.strategy.fetchOrderbook(pair);
  }
}
