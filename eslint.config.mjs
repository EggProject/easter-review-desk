import { defineConfig, globalIgnores } from "eslint/config"
import tseslint from "typescript-eslint"

export default defineConfig(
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
