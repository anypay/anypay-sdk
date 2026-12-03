/** Escapes one path segment. */
export function seg(s: string): string {
  return encodeURIComponent(s);
}

/** Formats a time for a query parameter. */
export function isoTime(t: Date | string): string {
  return t instanceof Date ? t.toISOString() : t;
}
