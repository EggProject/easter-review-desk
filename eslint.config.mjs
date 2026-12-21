import { defineConfig, globalIgnores } from "eslint/config"
import tseslint from "typescript-eslint"

const assertionRules = {
  "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
}

export default defineConfig(
  {
    files: ["_github/scripts/**/*.{ts,tsx,mts,cts}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: assertionRules,
  },
  globalIgnores(["**/dist/", "**/.output/", "**/.wxt/"]),
  // Registry files are kept as the shadcn CLI wrote them, so they are not linted.
  globalIgnores([
    "apps/web/src/components/ui/",
    "apps/web/src/hooks/use-mobile.ts",
    "apps/extension/src/components/ui/{button,field,input,label,separator}.tsx",
  ]),
  {
    files: [
      "apps/{web,server,mcp,deploy}/**/*.{ts,tsx,mts,cts}",
      "apps/extension/**/*.{ts,tsx,mts,cts}",
      "packages/{contract,mark-engine,test-kit}/**/*.{ts,tsx,mts,cts}",
      "scripts/**/*.{ts,tsx,mts,cts}",
    ],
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
