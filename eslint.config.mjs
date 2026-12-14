import { defineConfig, globalIgnores } from "eslint/config"
import tseslint from "typescript-eslint"

export default defineConfig(
  globalIgnores(["**/dist/", "**/.output/", "**/.wxt/"]),
  // Registry files are kept as the shadcn CLI wrote them, so they are not linted.
  globalIgnores([
    "apps/web/src/components/ui/",
    "apps/web/src/hooks/use-mobile.ts",
    "docs/extension/product/entrypoints/options/components/ui/",
  ]),
  {
    files: [
      "apps/{web,server,mcp}/**/*.{ts,tsx,mts,cts}",
      "docs/extension/product/**/*.{ts,tsx,mts,cts}",
      "packages/{contract,mark-engine,test-kit}/**/*.{ts,tsx,mts,cts}",
      "scripts/**/*.{ts,tsx,mts,cts}",
    ],
    extends: [tseslint.configs.strictTypeChecked],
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
