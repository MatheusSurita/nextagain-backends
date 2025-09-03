import { Injectable } from '@nestjs/common';
import { EURResponse, JPYResponse, KRWResponse, THBResponse } from './dto';

@Injectable()
export class DollarService {
  private dollar: number;
  private dollarKrw: number;
  private dollarJpy: number;
  private dollarThb: number;
  private dollarEur: number;

  constructor() {
    this.dollar = 0;
    this.dollarKrw = 0;
    this.dollarJpy = 0;
    this.dollarThb = 0;
    this.dollarEur = 0;
  }
  private async fetchDollar(): Promise<number> {
    const response = await fetch(
      `https://api.frankfurter.app/latest?from=USD&to=BRL`,
    );

    const data = await response.json();

    this.dollar = Number(data.rates.BRL);

    return this.dollar;
  }
  //
  private async fetchDollarToKrw(): Promise<number> {
    const response = await fetch(
      `https://api.frankfurter.app/latest?from=USD&to=KRW`,
    );

    const { rates } = (await response.json()) as KRWResponse;

    this.dollarKrw = Number(rates.KRW);

    return this.dollarKrw;
  }

  private async fetchDollarToJpy(): Promise<number> {
    const response = await fetch(
      `https://api.frankfurter.app/latest?from=USD&to=JPY`,
    );

    const { rates } = (await response.json()) as JPYResponse;

    this.dollarJpy = Number(rates.JPY);

    return this.dollarJpy;
  }
  private async fetchDollarToThb(): Promise<number> {
    const response = await fetch(
      `https://api.frankfurter.app/latest?from=USD&to=THB`,
    );

    const { rates } = (await response.json()) as THBResponse;

    this.dollarThb = Number(rates.THB);

    return this.dollarThb;
  }

  private async fetchDollarToEur(): Promise<number> {
    const response = await fetch(
      `https://api.frankfurter.app/latest?from=USD&to=EUR`,
    );

    const { rates } = (await response.json()) as EURResponse;

    this.dollarEur = Number(rates.EUR);

    return this.dollarEur;
  }

  public async getDollar(): Promise<number> {
    return await this.fetchDollar();
  }

  public async getDollarToKrw(): Promise<number> {
    return await this.fetchDollarToKrw();
  }

  public async getDollarToJpy(): Promise<number> {
    return await this.fetchDollarToJpy();
  }

  public async getDollarToThb(): Promise<number> {
    return await this.fetchDollarToThb();
  }
  public async getDollarToEur(): Promise<number> {
    return await this.fetchDollarToEur();
  }
}
