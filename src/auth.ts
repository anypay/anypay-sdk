/**
 * The security schemes of the OpenAPI document (`components.securitySchemes`). `"none"` is a public route.
 */
export type AuthScheme = "none" | "accessToken" | "appToken" | "emailPassword" | "bearerJwt";

/** Credentials a client can hold. Each operation uses the one its scheme needs. */
export interface Credentials {
  /** Account access token: the uid from `POST /access_tokens`. Sent as Basic base64("<uid>:"). */
  accessToken?: string;
  /** App access token, used by payment requests (`POST /r`). Same encoding as accessToken. */
  appToken?: string;
  /** Account email and password, used only to create an access token. Sent as Basic base64("<email>:<pw>"). */
  email?: string;
  password?: string;
  /** JWT from `client.account.login()`. Sent as Bearer <jwt>. */
  jwt?: string;
}

/**
 * Returns the Authorization header value for `scheme`. For `bearerJwt`, `username` is the token and
 * `password` is ignored. This is exactly what the client sends; it is exposed for the auth test vectors and
 * for callers that build requests themselves.
 */
export function authorizationHeader(scheme: AuthScheme, username: string, password = ""): string {
  switch (scheme) {
    case "accessToken":
    case "appToken":
      return basic(username, "");
    case "emailPassword":
      return basic(username, password);
    case "bearerJwt":
      return `Bearer ${username}`;
    default:
      throw new Error(`anypay: no Authorization header for auth scheme ${JSON.stringify(scheme)}`);
  }
}

/** The username and password the client would use for `scheme`, or undefined when it lacks them. */
export function credentialsFor(creds: Credentials, scheme: AuthScheme): [string, string] | undefined {
  switch (scheme) {
    case "accessToken":
      return creds.accessToken ? [creds.accessToken, ""] : undefined;
    case "appToken":
      return creds.appToken ? [creds.appToken, ""] : undefined;
    case "emailPassword":
      return creds.email ? [creds.email, creds.password ?? ""] : undefined;
    case "bearerJwt":
      return creds.jwt ? [creds.jwt, ""] : undefined;
    default:
      return undefined;
  }
}

function basic(user: string, pass: string): string {
  const bytes = new TextEncoder().encode(`${user}:${pass}`);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `Basic ${btoa(bin)}`;
}
