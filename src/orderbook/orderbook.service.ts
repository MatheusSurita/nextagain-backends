import { Inject, Injectable } from '@nestjs/common';
import { CoinService } from 'src/coins/coin.service';
import { DollarService } from 'src/dollar/dollar.service';
import {
  AscendexStrategy,
  BidgetStrategy,
  BigOneStrategy,
  BinanceStrategy,
  BingxStrategy,
  BitcoinTradeStrategy,
  BitfinexStrategy,
  BitflyerStrategy,
  BitforexStrategy,
  BithumpStrategy,
  BitkubStrategy,
  BitpandaStrategy,
  BitrueStrategy,
  BitsoStrategy,
  BitstampStrategy,
  BkexStrategy,
  BlockchainStrategy,
  BrasilBitcoinStrategy,
  BtcexStrategy,
  ByBitStrategy,
  CexStrategy,
  ChilizStrategy,
  CoinBaseStrategy,
  CoincheckStrategy,
  CoinsbitStrategy,
  CointrStrategy,
  CoinwStrategy,
  CryptoComStrategy,
  CryptologyStrategy,
  DYDYXStrategy,
  DextradeStrategy,
  DigifinexStrategy,
  ExchangeService,
  ExmarketsStrategy,
  FoxBitStrategy,
  GateIoTradeStrategy,
  GeminiStategy,
  HitBTCStrategy,
  HuobiStrategy,
  KrakenStrategy,
  KuCoinStratefy,
  LatokenStrategy,
  LbkexStrategy,
  MercadoBitcoinStrategy,
  MexcStrategy,
  NovaDAXStrategy,
  OkxStrategy,
  P2PB2BStrategy,
  PhemexStrategy,
  PionexStrategy,
  PolonieskStrategy,
  ProbitStrategy,
  WhitebitStrategy,
  WooStrategy,
  XTStrategy,
  ZtbStrategy,
} from 'src/exchange/exchange.service';
import { ExchangeStrategy } from 'src/exchange/strategies/dto';
import { UserService } from 'src/user/user.service';
import {
  ArbitrageOpportunity,
  Exchange,
  FilteredOrderbook,
  GetPaginatedDto,
} from './dto';
import { DbService } from 'src/db/db.service';
import { Prisma } from '@prisma/client';
interface ArbitrageCombination {
  buyExchangeId: string;
  sellExchangeId: string;
  coinId: number;
  name: string;
  ticker: string;
  isFanToken: boolean;
  image_url: string | null;
  buyTax: number;
  sellTax: number;
  total_count: number;
}

interface StrategyObject {
  [key: string]: ExchangeStrategy;
}

const exchangeStrategies: StrategyObject = {
  binance: new BinanceStrategy(),
  bitso: new BitsoStrategy(),
  brasilbitcoin: new BrasilBitcoinStrategy(),
  coinbase: new CoinBaseStrategy(),
  chiliz: new ChilizStrategy(),
  cex: new CexStrategy(),
  bithump: new BithumpStrategy(),
  probit: new ProbitStrategy(),
  p2pb2b: new P2PB2BStrategy(),
  digifinex: new DigifinexStrategy(),
  coinw: new CoinwStrategy(),
  xt: new XTStrategy(),
  phemex: new PhemexStrategy(),
  coincheck: new CoincheckStrategy(),
  ascendex: new AscendexStrategy(),
  lbank: new LbkexStrategy(),
  bkex: new BkexStrategy(),
  bitrue: new BitrueStrategy(),
  cryptocom: new CryptoComStrategy(),
  btcex: new BtcexStrategy(),
  coinsbit: new CoinsbitStrategy(),
  bingx: new BingxStrategy(),
  bigone: new BigOneStrategy(),
  gemini: new GeminiStategy(),
  whitebit: new WhitebitStrategy(),
  dextrade: new DextradeStrategy(),
  bitforex: new BitforexStrategy(),
  cryptology: new CryptologyStrategy(),
  woo: new WooStrategy(),
  latoken: new LatokenStrategy(),
  blockchain: new BlockchainStrategy(),
  bitpanda: new BitpandaStrategy(),
  cointr: new CointrStrategy(),
  exmarkets: new ExmarketsStrategy(),
  ztb: new ZtbStrategy(),
  bitflyer: new BitflyerStrategy(),
  dydyx: new DYDYXStrategy(),
  pionex: new PionexStrategy(),
  bitkub: new BitkubStrategy(),
  huobi: new HuobiStrategy(),
  kraken: new KrakenStrategy(),
  kucoin: new KuCoinStratefy(),
  novadax: new NovaDAXStrategy(),
  mercadobitcoin: new MercadoBitcoinStrategy(),
  hitbtc: new HitBTCStrategy(),
  bitfinex: new BitfinexStrategy(),
  bybit: new ByBitStrategy(),
  mexc: new MexcStrategy(),
  poloniex: new PolonieskStrategy(),
  bitstamp: new BitstampStrategy(),
  bitget: new BidgetStrategy(),
  okx: new OkxStrategy(),
  bitcointrade: new BitcoinTradeStrategy(),
  gateio: new GateIoTradeStrategy(),
  foxbit: new FoxBitStrategy(),
};

@Injectable()
export class OrderbookService {
  constructor(
    @Inject(ExchangeService)
    private readonly exchangeService: ExchangeService,
    @Inject(CoinService)
    private readonly coinService: CoinService,
    @Inject(UserService)
    private readonly userService: UserService,

    @Inject(DollarService)
    private readonly dollarService: DollarService,
    @Inject(DbService)
    private readonly prisma: DbService,
  ) {}

  private orderbookCache = new Map<string, { data: any; timestamp: number }>();
  public getExchanges() {
    return this.exchangeService.getExchanges();
  }

  public getCoins() {
    return this.coinService.getCoins();
  }

  public async getDollar() {
    return {
      dollar: await this.dollarService.getDollar(),
      dollarKrw: await this.dollarService.getDollarToKrw(),
      dollarJpy: await this.dollarService.getDollarToJpy(),
      dollarThb: await this.dollarService.getDollarToThb(),
      dollarEur: await this.dollarService.getDollarToEur(),
    };
  }

  formatExchangeName = (exchange: string): string => {
    return exchange.toLowerCase().replace(/\s/g, '');
  };
  fetchArbitrageOpportunity = async (
    coin: {
      name: string;
      ticker: string;
      isFanToken: boolean;
      imageUrl?: string;
    },
    buyExchanges: string[],
    sellExchanges: string[],
    taxes: {
      exchange: {
        name: string;
        fee: number;
        image_url: string | null;
        convert: boolean;
      };
      tax: number;
    }[],
    dollarValue: number,
  ): Promise<ArbitrageOpportunity> => {
    const uniqueId = `${coin.ticker}-${Date.now()}-${Math.random()}`;
    console.time(`fetchArbitrageOpportunity-${uniqueId}`);
    const { name, ticker, isFanToken, imageUrl } = coin;

    console.time(`fetchArbitrageOpportunity-${uniqueId}-orderBookPromises`);
    const orderBookPromises: Promise<Exchange>[] = [];

    const uniqueExchanges = Array.from(
      new Set([...buyExchanges, ...sellExchanges]),
    ).map((exchange) => this.formatExchangeName(exchange));

    for (const exchange of uniqueExchanges) {
      const exchangeStrategy = exchangeStrategies[exchange];
      if (exchangeStrategy) {
        const coinPair = exchangeStrategy.formatPair(
          ticker,
          'usdt',
          isFanToken,
        );

        orderBookPromises.push(
          this.fetchWithTimeout(
            exchangeStrategy.fetchOrderbook(coinPair, isFanToken),
            3000, // 3 segundos de timeout
          ),
        );
      }
    }

    const results = await Promise.allSettled(orderBookPromises);
    console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-orderBookPromises`);

    const orderBooks = results.reduce((acc, result) => {
      if (result.status === 'fulfilled' && result.value !== null) {
        acc.push(result.value);
      }
      return acc;
    }, [] as Exchange[]);
    if (orderBooks.length === 0) {
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}`);
      return null;
    }

    console.time(`fetchArbitrageOpportunity-${uniqueId}-processing`);
    const lowestAsk = orderBooks.reduce(
      (acc, exchange) => {
        const isContained = buyExchanges.some(
          (element) =>
            this.formatExchangeName(element) ===
            this.formatExchangeName(exchange.name.toLowerCase()),
        );
        if (isContained) {
          const priceInUSD = exchange.isUSD
            ? exchange.ask.price
            : exchange.ask.price / dollarValue;

          if (priceInUSD < acc.price) {
            return {
              exchange: exchange.name,
              isUSD: exchange.isUSD,
              image_url: exchange.image_url,
              orderbook: acc.orderbook,
              ...exchange.ask,
            };
          }
        }
        return acc;
      },
      {
        exchange: '',
        price: 9999999999999,
        amount: 0,
        image_url: undefined,
        isUSD: true,
      } as FilteredOrderbook,
    );

    const highestBid = orderBooks.reduce(
      (acc, exchange) => {
        const isContained = sellExchanges.some(
          (element) =>
            this.formatExchangeName(element) ===
            this.formatExchangeName(exchange.name.toLowerCase()),
        );

        const notSelectedBuyExchange =
          this.formatExchangeName(lowestAsk.exchange) !==
          this.formatExchangeName(exchange.name);

        if (isContained && notSelectedBuyExchange) {
          const priceInUSD = exchange.isUSD
            ? exchange.bid.price
            : exchange.bid.price / dollarValue;

          if (priceInUSD > acc.price) {
            return {
              exchange: exchange.name,
              isUSD: exchange.isUSD,
              image_url: exchange.image_url,
              orderbook: acc.orderbook,
              ...exchange.bid,
            };
          }
        }
        return acc;
      },
      {
        exchange: '',
        price: 0,
        amount: 0,
        image_url: undefined,
        isUSD: true,
        orderbook: {},
      } as FilteredOrderbook,
    );

    console.time(`fetchArbitrageOpportunity-${uniqueId}-convertOrderbook`);
    const lowestAskExchangeName = this.formatExchangeName(lowestAsk.exchange);
    if (!exchangeStrategies[lowestAskExchangeName]) {
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-convertOrderbook`);
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-processing`);
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}`);
      return null;
    }
    const lowestAskPair = exchangeStrategies[lowestAskExchangeName]!.formatPair(
      ticker,
      'usdt',
      isFanToken,
    );

    const lowestAskKey = `${lowestAskExchangeName}-${lowestAskPair}-${isFanToken}`;
    try {
      const MAX_AGE = 10000; // 10 segundos em ms
      const cached = this.orderbookCache.get(lowestAskKey);
      if (cached && Date.now() - cached.timestamp < MAX_AGE) {
        lowestAsk.orderbook = cached.data;
      } else {
        const orderbook = await exchangeStrategies[
          lowestAskExchangeName
        ].convertOrderbook(lowestAskPair, isFanToken);
        this.orderbookCache.set(lowestAskKey, {
          data: orderbook,
          timestamp: Date.now(),
        });
        lowestAsk.orderbook = orderbook;
      }
    } catch (error) {
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-convertOrderbook`);
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-processing`);
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}`);
      return null;
    }

    const highestBidExchangeName = this.formatExchangeName(highestBid.exchange);
    if (!exchangeStrategies[highestBidExchangeName]) {
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-convertOrderbook`);
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-processing`);
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}`);
      return null;
    }

    const highestBidPair = exchangeStrategies[
      highestBidExchangeName
    ]!.formatPair(ticker, 'usdt', isFanToken);

    const highestBidKey = `${highestBidExchangeName}-${highestBidPair}-${isFanToken}`;
    try {
      if (this.orderbookCache.has(highestBidKey)) {
        highestBid.orderbook = this.orderbookCache.get(highestBidKey).data;
      } else {
        const orderbook = await exchangeStrategies[
          highestBidExchangeName
        ]!.convertOrderbook(highestBidPair, isFanToken);
        this.orderbookCache.set(highestBidKey, {
          data: orderbook,
          timestamp: Date.now(),
        });
        highestBid.orderbook = orderbook;
      }
    } catch (error) {
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-convertOrderbook`);
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-processing`);
      console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}`);
      return null;
    }

    console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-convertOrderbook`);

    const exchanges = this.exchangeService.getExchanges();
    const lowestAskTax = taxes.find((tax) => {
      const exchange = exchanges.find(
        (ex) => ex.name.toLowerCase() === tax.exchange.name.toLowerCase(),
      );

      if (exchange) {
        const formattedTaxName = this.formatExchangeName(
          exchange.name.toLowerCase().trim(),
        );
        const formattedLowestAsk = this.formatExchangeName(
          lowestAsk.exchange.toLowerCase().trim(),
        );

        return formattedTaxName === formattedLowestAsk;
      }

      return false;
    });

    const lowestAskExchange = exchanges.find(
      (exchange) =>
        exchange.name.toLowerCase().trim() ===
        lowestAsk.exchange.toLowerCase().trim(),
    );
    const highestBidExchange = exchanges.find(
      (exchange) =>
        exchange.name.toLowerCase().trim() ===
        highestBid.exchange.toLowerCase().trim(),
    );

    const lowestAskFee = lowestAskExchange?.fee ?? 0;
    const highestBidFee = highestBidExchange?.fee ?? 0;

    lowestAsk.image_url = lowestAskExchange?.image_url ?? '';
    highestBid.image_url = highestBidExchange?.image_url ?? '';

    const bidPrice = highestBid.isUSD
      ? highestBid.price * dollarValue
      : highestBid.price;
    const askPrice = lowestAsk.isUSD
      ? lowestAsk.price * dollarValue
      : lowestAsk.price;
    const spread = ((bidPrice - askPrice) / askPrice) * 100;

    console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}-processing`);
    console.timeEnd(`fetchArbitrageOpportunity-${uniqueId}`);
    return {
      coin: name,
      coinImage: imageUrl,
      ticker,
      lowestAsk,
      highestBid,
      tax: (lowestAskTax?.tax ?? 0) * lowestAsk.price,
      fee: lowestAskFee + highestBidFee,
      spread,
    };
  };

  public async getPaginatedOptimized(dto: GetPaginatedDto) {
    console.time('getPaginatedOptimized-total');
    const {
      buyExchanges,
      sellExchanges,
      isChecked,
      dollarValue,
      cursor,
      limit,
    } = dto;

    const offset = (cursor - 1) * limit;

    console.time('getPaginatedOptimized-exchangeData');
    const exchangeData = await this.prisma.exchange.findMany({
      where: {
        name: { in: [...buyExchanges, ...sellExchanges] },
      },
      select: {
        id: true,
        name: true,
      },
    });
    console.timeEnd('getPaginatedOptimized-exchangeData');

    const exchangeNameToId = new Map<string, string>();
    const exchangeIdToName = new Map<string, string>();

    exchangeData.forEach((exchange) => {
      exchangeNameToId.set(exchange.name, exchange.id);
      exchangeIdToName.set(exchange.id, exchange.name);
    });

    const buyExchangeIds = buyExchanges
      .map((name) => exchangeNameToId.get(name))
      .filter((id): id is string => id !== undefined);

    const sellExchangeIds = sellExchanges
      .map((name) => exchangeNameToId.get(name))
      .filter((id): id is string => id !== undefined);

    console.time('getPaginatedOptimized-arbitrageCombinations');
    const arbitrageCombinations = await this.prisma.$queryRaw<
      ArbitrageCombination[]
    >(
      Prisma.sql`
      SELECT
        buyExchange.id AS "buyExchangeId",
        sellExchange.id AS "sellExchangeId",
        coin.id AS "coinId",
        coin.name,
        coin.ticker,
        coin.isFanToken,
        coin.image_url,
        buyTax.tax AS "buyTax",
        sellTax.tax AS "sellTax",
        COUNT(*) OVER() AS "total_count"
      FROM Coin coin
      INNER JOIN ExchangeCoinTax buyTax ON buyTax.coinId = coin.id
      INNER JOIN Exchange buyExchange ON buyExchange.id = buyTax.exchangeId
      INNER JOIN ExchangeCoinTax sellTax ON sellTax.coinId = coin.id
      INNER JOIN Exchange sellExchange ON sellExchange.id = sellTax.exchangeId
      WHERE
        buyExchange.id IN (${Prisma.join(buyExchangeIds)})
        AND sellExchange.id IN (${Prisma.join(sellExchangeIds)})
        AND buyExchange.id != sellExchange.id
        AND coin.active = true
        ${isChecked ? Prisma.sql`AND coin.isFanToken = true` : Prisma.empty}
      LIMIT ${Prisma.raw(limit.toString())} OFFSET ${Prisma.raw(offset.toString())}
    `,
    );
    console.timeEnd('getPaginatedOptimized-arbitrageCombinations');

    const totalCombinationsCount =
      arbitrageCombinations.length > 0
        ? Number(arbitrageCombinations[0].total_count)
        : 0;
    const totalPages = Math.ceil(totalCombinationsCount / limit);

    console.time('getPaginatedOptimized-arbitrageOpportunities');
    const arbitrageOpportunitiesPromises = arbitrageCombinations.map((combo) =>
      this.fetchArbitrageOpportunity(
        {
          name: combo.name,
          ticker: combo.ticker,
          isFanToken: combo.isFanToken,
          imageUrl: combo.image_url ?? undefined,
        },
        [exchangeIdToName.get(combo.buyExchangeId)!],
        [exchangeIdToName.get(combo.sellExchangeId)!],
        [
          {
            exchange: {
              name: exchangeIdToName.get(combo.buyExchangeId)!,
              fee: combo.buyTax,
              image_url: null,
              convert: false,
            },
            tax: combo.buyTax,
          },
          {
            exchange: {
              name: exchangeIdToName.get(combo.sellExchangeId)!,
              fee: combo.sellTax,
              image_url: null,
              convert: false,
            },
            tax: combo.sellTax,
          },
        ],
        dollarValue,
      ),
    );

    const results = await Promise.allSettled(arbitrageOpportunitiesPromises);
    console.timeEnd('getPaginatedOptimized-arbitrageOpportunities');

    const moedasBuscadas = arbitrageCombinations.map((combo) => ({
      id: combo.coinId,
      name: combo.name,
      ticker: combo.ticker,
      image_url: combo.image_url,
    }));

    const fulfilledResults = results
      .filter((result) => result.status === 'fulfilled')
      .map(
        (result: PromiseFulfilledResult<ArbitrageOpportunity | null>) =>
          result.value,
      )
      .filter((opportunity) => opportunity !== null);

    const hasMoreCoins = arbitrageCombinations.length === limit;

    const fulfilledTickers = new Set(
      fulfilledResults.map((opportunity) => opportunity!.ticker),
    );
    const orphanCoins = moedasBuscadas.filter(
      (coin) => !fulfilledTickers.has(coin.ticker),
    );

    console.timeEnd('getPaginatedOptimized-total');
    return {
      arbitrageOpportunities: fulfilledResults,
      nextCursor: hasMoreCoins ? cursor + 1 : 1,
      totalPages,
      moedasBuscadas,
      orphanCoins,
    };
  }

  fetchWithTimeout = async (promise, timeoutMs = 2000) => {
    return Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Timeout')), timeoutMs),
      ),
    ]);
  };
}
