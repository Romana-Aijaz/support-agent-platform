import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["node_modules", ".next", "coverage", "playwright-report", "test-results", "next-env.d.ts", "public/mockServiceWorker.js", "src/api/schema.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["src/**/*.{ts,tsx}"], ...reactHooks.configs.flat.recommended },
  { files: ["scripts/**"], languageOptions: { globals: { process: "readonly" } } },
  { files: ["src/**", "tests/**", "e2e/**"], rules: { "no-restricted-globals": ["error", { name: "fetch", message: "Use the generated API client in src/api/client.ts." }] } },
  {
    files: ["src/app/**", "src/components/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Ticket, customer and log text is untrusted. Render it as text." },
        { selector: "Literal[value=/#[0-9a-fA-F]{6}\\b/]", message: "Use a color token from src/styles/tokens.css." },
      ],
    },
  },
);
