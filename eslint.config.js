import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "node_modules", "spec", "src/generated", "src/events/generated", "coverage"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["test/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: { console: "readonly", structuredClone: "readonly", process: "readonly", Response: "readonly" },
    },
  },
);
