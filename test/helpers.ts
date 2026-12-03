import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const specDir = path.join(root, "spec");

/** Reads every *.json vector in spec/vectors/<kind>, except the vector schema. */
export function loadVectors<T = Record<string, unknown>>(kind: string): { file: string; vector: T }[] {
  const dir = path.join(specDir, "vectors", kind);
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".schema.json"))
    .sort();
  if (files.length === 0) throw new Error(`no ${kind} vectors in ${dir}`);
  return files.map((file) => ({ file, vector: JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as T }));
}

export interface Captured {
  method: string;
  url: URL;
  headers: Headers;
  body: string | undefined;
}

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };

/**
 * A fetch stand-in. Each call is recorded in `calls` and answered by `reply` (a fixed answer or a function of
 * the request). Non-string bodies are sent as JSON.
 */
export function fakeFetch(reply: Reply | ((req: Captured) => Reply | Promise<Reply>)) {
  const calls: Captured[] = [];
  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (init?.signal?.aborted) throw init.signal.reason ?? new Error("aborted");
    const req: Captured = {
      method: init?.method ?? "GET",
      url: new URL(String(input)),
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? init.body : undefined,
    };
    calls.push(req);
    const r = typeof reply === "function" ? await reply(req) : reply;
    const body = r.body === undefined ? "" : typeof r.body === "string" ? r.body : JSON.stringify(r.body);
    return new Response(body, {
      status: r.status ?? 200,
      headers: { "Content-Type": "application/json", ...(r.headers ?? {}) },
    });
  };
  return { fetch: fetchFn as typeof fetch, calls };
}
