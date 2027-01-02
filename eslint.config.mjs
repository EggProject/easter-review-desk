import { defineConfig, globalIgnores } from "eslint/config"
import i18next from "eslint-plugin-i18next"
import tseslint from "typescript-eslint"
import translations from "./packages/i18n/config.json" with { type: "json" }

const assertionRules = {
  "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
}

// The image build and CI share one Vite command. A loader override would let them diverge again.
const loaderOverride = {
  selector: ":matches(Literal[value=/configLoader/], TemplateElement[value.raw=/configLoader/], Property[key.name='configLoader'])",
  message: "Build with the default Vite config loader, as the released image does. Run build:application for the product.",
}
// Vite rewrites this call in bundled configuration, and Bun cannot resolve the result.
const resolvedModule = {
  selector: "MemberExpression[object.type='MetaProperty'][property.name='resolve']",
  message: "Bun cannot resolve import.meta.resolve in a bundled Vite configuration. Export new URL(path, import.meta.url) from the package that owns the file.",
}

const literalGate = {
  files: ["apps/{web,extension}/src/**/*.{ts,tsx}", "packages/theme-boot/src/splash/**/*.{ts,tsx}", "packages/{desk-navigation,i18n,review-state,theme-preferences,translations,translation-catalogues,screen-*,ui-*}/src/**/*.{ts,tsx}", "packages/{chrome-integration,extension-mark-card,extension-options,extension-panel,extension-sign-in,extension-submit-feedback,extension-target-select,page-capture,tab-drafts}/src/**/*.{ts,tsx}"],
  ignores: ["**/*.test.{ts,tsx}", "packages/translation-catalogues/src/{i18next,resources}.d.ts"],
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
      "packages/{catalogue-checks,contract,deployment-settings,i18n,image-build,mark-anchor,mark-drawing,mark-engine,mark-target,theme,theme-boot,theme-registry,theme-styles,translation-catalogues,translations,upgrade-checks}/**/*.{ts,tsx,mts,cts}",
      "packages/{browser-harness,browser-inputs,planner-tests,test-fixtures,test-kit}/**/*.{ts,tsx,mts,cts}",
      "packages/{domain-schemas,extension-messages,frame-messages,http-contract,mcp-contract}/**/*.{ts,tsx,mts,cts}",
      "packages/{desk-navigation,review-state,theme-preferences,screen-*,ui-*}/**/*.{ts,tsx,mts,cts}",
      "packages/{chrome-integration,extension-mark-card,extension-options,extension-panel,extension-sign-in,extension-submit-feedback,extension-target-select,page-capture,tab-drafts}/**/*.{ts,tsx,mts,cts}",
      "packages/{event-delivery,hyper-transport,identity,review-operations,storage,submission-access}/**/*.{ts,tsx,mts,cts}",
      "scripts/**/*.{ts,tsx,mts,cts}",
    ],
    // Registry files still receive the same translation checks as other UI.
    ignores: ["apps/web/src/components/ui/**", "packages/theme-preferences/src/hooks/use-mobile.ts"],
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
  {
    files: ["{apps,packages,scripts,.github/scripts}/**/*.{ts,tsx,mts,cts}"],
    rules: { "no-restricted-syntax": ["error", loaderOverride] },
  },
  {
    files: ["apps/*/*.{ts,mts}", "apps/*/src/**/*.{ts,tsx,mts}", "packages/*/src/**/*.{ts,tsx,mts}", "scripts/warnings/**/*.{ts,mts}"],
    rules: { "no-restricted-syntax": ["error", loaderOverride, resolvedModule] },
  },
)
