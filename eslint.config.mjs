import { defineConfig, globalIgnores } from "eslint/config"
import i18next from "eslint-plugin-i18next"
import tseslint from "typescript-eslint"
import translations from "./packages/i18n/config.json" with { type: "json" }

const assertionRules = {
  "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
}

const literalGate = {
  files: ["apps/{web,extension}/src/**/*.{ts,tsx}", "packages/i18n/src/**/*.{ts,tsx}"],
  ignores: ["**/*.test.{ts,tsx}", "packages/i18n/src/{i18next,resources}.d.ts"],
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
  },
  plugins: { i18next },
  rules: {
    "no-restricted-imports": ["error", { patterns: ["**/*.test", "**/*.test.*"] }],
    "i18next/no-literal-string": ["error", {
      mode: "all",
      "should-validate-template": true,
      words: { exclude: translations.literalGate.words.map(entry => entry.pattern) },
      "object-properties": { exclude: [] },
    }],
  },
}

export default defineConfig(
  {
    files: [".github/scripts/**/*.{ts,tsx,mts,cts}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: assertionRules,
  },
  globalIgnores(["**/dist/", "**/.output/", "**/.wxt/"]),
  literalGate,
  {
    files: [
      "apps/{web,server,mcp,deploy}/**/*.{ts,tsx,mts,cts}",
      "apps/extension/**/*.{ts,tsx,mts,cts}",
      "packages/{contract,i18n,mark-engine,test-kit,theme}/**/*.{ts,tsx,mts,cts}",
      "scripts/**/*.{ts,tsx,mts,cts}",
    ],
    // Registry files still receive the same translation checks as other UI.
    ignores: ["apps/web/src/components/ui/**", "apps/web/src/hooks/use-mobile.ts"],
    extends: [tseslint.configs.strictTypeChecked],
    rules: assertionRules,
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["scripts/**/*.{ts,tsx,mts,cts}"],
    ignores: ["scripts/quality/fixtures/**"],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: "./scripts/quality/tsconfig.json",
      },
    },
  },
)
