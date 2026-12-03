import { defineConfig } from "tsup";

export default defineConfig({
  entry: { index: "src/index.ts", events: "src/events/index.ts" },
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  target: "es2022",
  splitting: false,
});
