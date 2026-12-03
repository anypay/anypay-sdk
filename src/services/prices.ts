import type { Anypay, RequestOptions } from "../client.js";
import { seg } from "../internal.js";
import { type AmountInput, Decimal } from "../money.js";
import type { Coin, Price, PricePoint } from "../types.js";

/** Prices, conversions and coins. All public. Get it from `client.prices`. */
export class PricesService {
  constructor(private readonly client: Anypay) {}

  /** Current prices (`GET /api/v1/prices`, operation listPrices). */
  async list(opts?: RequestOptions): Promise<Price[]> {
    const out = await this.client.call<{ prices: Price[] }>({
      method: "GET",
      path: "/api/v1/prices",
      signal: opts?.signal,
    });
    return out.prices;
  }

  /** Price history of a currency (`GET /api/v1/prices/{currency}/history`, operation getPriceHistory). */
  async history(currency: string, opts?: RequestOptions): Promise<PricePoint[]> {
    return this.client.call<PricePoint[]>({
      method: "GET",
      path: `/api/v1/prices/${seg(currency)}/history`,
      signal: opts?.signal,
    });
  }

  /**
   * Converts an amount between currencies (`GET /convert/{amount}-{from}/to-{to}`, operation convertPrice).
   * Returns the `conversion` object; its shape is not settled in the spec.
   */
  async convert(amount: AmountInput, from: string, to: string, opts?: RequestOptions): Promise<unknown> {
    const out = await this.client.call<{ conversion: unknown }>({
      method: "GET",
      path: `/convert/${seg(Decimal.from(amount).toString())}-${seg(from)}/to-${seg(to)}`,
      signal: opts?.signal,
    });
    return out.conversion;
  }

  /** Base currencies (`GET /base_currencies`, operation listBaseCurrencies). Shape not settled in the spec. */
  async baseCurrencies(opts?: RequestOptions): Promise<unknown> {
    return this.client.call({ method: "GET", path: "/base_currencies", signal: opts?.signal });
  }

  /** Coins the server supports (`GET /v1/api/system/coins`, operation listCoins). */
  async coins(opts?: RequestOptions): Promise<Coin[]> {
    const out = await this.client.call<{ coins: Coin[] }>({
      method: "GET",
      path: "/v1/api/system/coins",
      signal: opts?.signal,
    });
    return out.coins;
  }
}
