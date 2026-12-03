import type { AuthScheme } from "./auth.js";

/**
 * What kind of failure an {@link APIError} is, from its status (and, for two server quirks, the operation):
 *
 * - `unauthorized`: 401.
 * - `not_found`: 404, or the 500 the server sends for an unknown uid on `invoices.get`.
 * - `bad_request`: 400.
 * - `already_cancelled`: `invoices.cancel` on an invoice that was already cancelled (the server sends a 500).
 * - `server_error`: any other 5xx.
 * - `api_error`: any other non-2xx status.
 */
export type APIErrorCode =
  "unauthorized" | "not_found" | "bad_request" | "already_cancelled" | "server_error" | "api_error";

/** Base class of every error this library throws on purpose. */
export class AnypayError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AnypayError";
  }
}

/** The operation needs a credential the client does not have. Nothing was sent. */
export class NoCredentialsError extends AnypayError {
  readonly code = "no_credentials";
  constructor(readonly scheme: AuthScheme) {
    super(`anypay: missing credentials: ${hint[scheme] ?? "this operation needs credentials"}`);
    this.name = "NoCredentialsError";
  }
}

const hint: Partial<Record<AuthScheme, string>> = {
  accessToken: "this operation needs an access token (accessToken option)",
  appToken: "this operation needs an app token (appToken option)",
  emailPassword: "this operation needs an email and password (email and password options)",
  bearerJwt: "this operation needs a JWT from account.login() (jwt option)",
};

/** The request could not be sent or its answer could not be read (network error, timeout, invalid JSON). */
export class ConnectionError extends AnypayError {
  readonly code = "connection_error";
  constructor(
    readonly method: string,
    readonly path: string,
    cause: unknown,
  ) {
    super(`anypay: ${method} ${path}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = "ConnectionError";
  }
}

/** A non-2xx answer from the server. */
export class APIError extends AnypayError {
  /** HTTP status. */
  readonly status: number;
  /** The server's message: Boom `message`, or the `error` of a `{"error": "..."}` body, or the status text. */
  readonly serverMessage: string;
  /** The Boom `error` field (for example "Not Found"), if any. */
  readonly errorName: string | undefined;
  /** The response body as text. */
  readonly body: string;
  /** The response body parsed as JSON, or undefined when it is not JSON. */
  readonly json: unknown;
  code: APIErrorCode;

  constructor(
    readonly method: string,
    readonly path: string,
    status: number,
    body: string,
    headers?: Headers,
  ) {
    let json: unknown;
    try {
      json = body === "" ? undefined : JSON.parse(body);
    } catch {
      json = undefined;
    }
    let msg = "";
    let errorName: string | undefined;
    if (json && typeof json === "object" && !Array.isArray(json)) {
      const o = json as Record<string, unknown>;
      if (typeof o.message === "string" && o.message !== "") {
        msg = o.message;
        errorName = typeof o.error === "string" ? o.error : undefined;
      } else if (typeof o.error === "string") {
        msg = o.error;
      }
    }
    if (msg === "") msg = statusText[status] ?? `HTTP ${status}`;
    super(`anypay: ${method} ${path}: ${status} ${msg}`);
    this.name = "APIError";
    this.status = status;
    this.serverMessage = msg;
    this.errorName = errorName;
    this.body = body;
    this.json = json;
    this.headers = headers;
    this.code = codeFor(status);
  }

  /** Response headers, when available. */
  readonly headers: Headers | undefined;
}

function codeFor(status: number): APIErrorCode {
  if (status === 401) return "unauthorized";
  if (status === 404) return "not_found";
  if (status === 400) return "bad_request";
  if (status >= 500) return "server_error";
  return "api_error";
}

const statusText: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  422: "Unprocessable Entity",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
};

/** Whether `err` is an {@link APIError} with the given code. */
export function isAPIError(err: unknown, code?: APIErrorCode): err is APIError {
  return err instanceof APIError && (code === undefined || err.code === code);
}
