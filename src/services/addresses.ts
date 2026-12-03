import type { Anypay, RequestOptions } from "../client.js";
import { seg } from "../internal.js";
import type { AccountAddress, SetAddressParams, SetAddressResult } from "../types.js";

/** Receiving addresses of the authenticated account (JWT). Get it from `client.addresses`. */
export class AddressesService {
  constructor(private readonly client: Anypay) {}

  /** Lists the account's addresses (`GET /v1/api/account/addresses`, operation listAddresses). */
  async list(opts?: RequestOptions): Promise<AccountAddress[]> {
    const out = await this.client.call<{ addresses: AccountAddress[] }>({
      method: "GET",
      path: "/v1/api/account/addresses",
      auth: "bearerJwt",
      signal: opts?.signal,
    });
    return out.addresses;
  }

  /** Sets the receiving address for a chain and currency (`POST /v1/api/account/addresses`, operation setAddress). */
  async set(params: SetAddressParams, opts?: RequestOptions): Promise<SetAddressResult> {
    const out = await this.client.call<{ address: SetAddressResult }>({
      method: "POST",
      path: "/v1/api/account/addresses",
      auth: "bearerJwt",
      body: params,
      signal: opts?.signal,
    });
    return out.address;
  }

  /** Removes the address for a currency code (`DELETE /v1/api/account/addresses/{code}`, operation removeAddress). */
  async remove(code: string, opts?: RequestOptions): Promise<unknown> {
    return this.client.call({
      method: "DELETE",
      path: `/v1/api/account/addresses/${seg(code)}`,
      auth: "bearerJwt",
      signal: opts?.signal,
    });
  }
}
