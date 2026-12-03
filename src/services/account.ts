import type { Anypay, RequestOptions } from "../client.js";
import type { AccessToken, Account, LoginResult, PageParams } from "../types.js";

/** Access tokens, login and the authenticated account. Get it from `client.account`. */
export class AccountService {
  constructor(private readonly client: Anypay) {}

  /**
   * Creates an account access token from the email and password options (`POST /access_tokens`, operation
   * createAccessToken). Pass the returned `uid` as the `accessToken` option.
   */
  async createAccessToken(opts?: RequestOptions): Promise<AccessToken> {
    return this.client.call<AccessToken>({
      method: "POST",
      path: "/access_tokens",
      auth: "emailPassword",
      body: {},
      signal: opts?.signal,
    });
  }

  /**
   * Logs in (`POST /v1/api/account/login`, operation login) and returns the user and a JWT. Use it with
   * `client.with({ jwt: result.accessToken })`.
   */
  async login(email: string, password: string, opts?: RequestOptions): Promise<LoginResult> {
    return this.client.call<LoginResult>({
      method: "POST",
      path: "/v1/api/account/login",
      body: { email, password },
      signal: opts?.signal,
    });
  }

  /** Registers an account (`POST /v1/api/account/register`, operation registerAccount). */
  async register(email: string, password: string, opts?: RequestOptions): Promise<unknown> {
    return this.client.call({
      method: "POST",
      path: "/v1/api/account/register",
      body: { email, password },
      signal: opts?.signal,
    });
  }

  /** Sends a password reset email (`POST /v1/api/account/password-reset`, operation requestPasswordReset). */
  async requestPasswordReset(email: string, opts?: RequestOptions): Promise<void> {
    await this.client.request({
      method: "POST",
      path: "/v1/api/account/password-reset",
      body: { email },
      signal: opts?.signal,
    });
  }

  /** The authenticated account (`GET /v1/api/account/my-account`, operation getMyAccount, JWT). */
  async me(opts?: RequestOptions): Promise<Account> {
    const out = await this.client.call<{ user: Account }>({
      method: "GET",
      path: "/v1/api/account/my-account",
      auth: "bearerJwt",
      signal: opts?.signal,
    });
    return out.user;
  }

  /**
   * Payments of the account (`GET /v1/api/account/payments`, operation listPayments, JWT). The shape is not
   * settled in the spec.
   */
  async payments(params: PageParams = {}, opts?: RequestOptions): Promise<unknown> {
    return this.client.call({
      method: "GET",
      path: "/v1/api/account/payments",
      auth: "bearerJwt",
      query: { limit: params.limit, offset: params.offset },
      signal: opts?.signal,
    });
  }
}
