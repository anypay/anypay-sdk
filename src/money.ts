/**
 * Money is never a binary float in this library (spec decision D3).
 *
 * Requests send amounts as decimal strings ("10.50", OpenAPI `RequestAmount`). Responses send JSON numbers
 * (OpenAPI `Amount`); {@link Decimal.fromNumber} turns one into its canonical decimal string.
 */

/** common.v1.json#/$defs/Decimal */
const DECIMAL_RE = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/;

/** A string that is not a canonical decimal, or a number that is not finite (vector error `invalid_decimal`). */
export class InvalidDecimalError extends Error {
  readonly code = "invalid_decimal";
  constructor(readonly input: unknown) {
    super(`anypay: invalid_decimal: ${typeof input === "string" ? JSON.stringify(input) : String(input)}`);
    this.name = "InvalidDecimalError";
  }
}

/** Anything the client accepts as a request amount. Numbers are converted with {@link Decimal.fromNumber}. */
export type AmountInput = Decimal | string | number;

/**
 * An exact decimal amount, kept as its canonical string. It serializes to a JSON string, so it can be put
 * straight into a request body.
 */
export class Decimal {
  private constructor(private readonly value: string) {}

  /**
   * Parses a canonical decimal string such as "10.50". Exponents, a leading or trailing point, leading zeros
   * and NaN are rejected. Digits are kept as given, including trailing zeros.
   */
  static parse(s: string): Decimal {
    if (typeof s !== "string" || !DECIMAL_RE.test(s)) throw new InvalidDecimalError(s);
    return new Decimal(negZero(s));
  }

  /**
   * Returns the shortest decimal that reads back as `n`, written without an exponent: 1e-8 gives
   * "0.00000001" and 100 gives "100". NaN and infinities throw. Prefer {@link Decimal.parse} when you have
   * the amount as text: a number may already have lost digits.
   */
  static fromNumber(n: number): Decimal {
    if (typeof n !== "number" || !Number.isFinite(n)) throw new InvalidDecimalError(n);
    return new Decimal(negZero(expandExponent(String(n))));
  }

  /** Accepts a Decimal, a canonical decimal string or a finite number. */
  static from(v: AmountInput): Decimal {
    if (v instanceof Decimal) return v;
    if (typeof v === "number") return Decimal.fromNumber(v);
    return Decimal.parse(v);
  }

  /** Whether `s` is a canonical decimal string. */
  static isDecimal(s: unknown): s is string {
    return typeof s === "string" && DECIMAL_RE.test(s);
  }

  /** The canonical decimal string. */
  toString(): string {
    return this.value;
  }

  /** JSON form: the decimal string. */
  toJSON(): string {
    return this.value;
  }

  /** The amount as a number, which can lose precision. Use it for display only. */
  toNumber(): number {
    return Number(this.value);
  }

  /** Whether the amount is zero. */
  isZero(): boolean {
    return /^-?0(\.0+)?$/.test(this.value);
  }
}

function negZero(s: string): string {
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** Writes the output of String(number) without an exponent ("1e-8" -> "0.00000001"). */
function expandExponent(s: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const sign = m[1] ?? "";
  const int = m[2] ?? "";
  const frac = m[3] ?? "";
  const exp = Number(m[4]);
  const digits = int + frac;
  const point = int.length + exp;
  let out: string;
  if (point <= 0) out = `0.${"0".repeat(-point)}${digits}`;
  else if (point >= digits.length) out = digits + "0".repeat(point - digits.length);
  else out = `${digits.slice(0, point)}.${digits.slice(point)}`;
  out = out.replace(/^0+(?=\d)/, "");
  if (out.includes(".")) out = out.replace(/0+$/, "").replace(/\.$/, "");
  return sign + out;
}
