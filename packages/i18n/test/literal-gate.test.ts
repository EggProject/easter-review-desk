import { ESLint } from "eslint"
import { runLinter } from "i18next-cli"
import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { aroundAll, expect, it } from "vitest"
import configuration from "../i18next.config.ts"
import { i18nConfig } from "../src/runtime.ts"

const customAttribute = {
  path: "apps/extension/src/empty-state.tsx",
  source: 'export default <ReviewList emptyMessage="Nincs több tétel" />',
  reported: 'emptyMessage="Nincs több tétel"',
}

const literals = [
  ...[
    "chrome-integration", "extension-sign-in", "page-capture", "tab-drafts",
    "extension-mark-card", "extension-options", "extension-panel", "extension-submit-feedback", "extension-target-select",
  ].map(name => ({
    path: "packages/" + name + "/src/notification.ts",
    source: 'export const message = "A kép mentése sikertelen"',
    reported: 'message = "A kép mentése sikertelen"',
  })),
  ...[
    "desk-navigation", "review-state", "ui-button", "ui-dialog", "ui-card", "ui-dropdown-menu", "ui-decision-text",
    "ui-alert-dialog", "ui-button-group", "ui-command", "ui-context-menu", "ui-field",
    "ui-hover-card", "ui-input-group", "ui-item", "ui-media-player", "ui-popover",
    "ui-radio-group", "ui-resizable", "ui-select", "ui-sidebar", "ui-slider",
    "ui-table", "ui-tabs", "ui-toast", "ui-toggle-group",
    "ui-mark-color-picker", "ui-mark-editor", "ui-mark-shape-picker", "ui-picture-mark-form",
    "screen-authorize", "screen-consent", "screen-decisions", "screen-inbox",
    "screen-session-error", "screen-sign-in", "screen-submissions", "ui-account",
    "ui-app-header", "ui-app-ready", "ui-app-sidebar", "ui-archived-thumbnail",
    "ui-arrival-notifier", "ui-assign-dialog", "ui-command-palette", "ui-decision-sheet",
    "ui-decisions-table", "ui-decisions-toolbar", "ui-enable-notifications", "ui-inbox-badges",
    "ui-inbox-list", "ui-inbox-preview", "ui-inbox-toolbar", "ui-keyboard-help",
    "ui-nav-main", "ui-submission-card", "ui-theme-switcher",
    "ui-picture-mark-list", "ui-picture-mark-overlay", "ui-pixel-width", "ui-review-decision",
    "ui-review-details", "ui-review-draft", "ui-review-frame", "ui-review-side-panel",
    "ui-batch-detail", "ui-batch-parts", "ui-batch-result", "ui-decided-frames",
    "ui-frame-comment", "ui-frame-picture", "ui-ok-question", "ui-image-toolbar",
    "ui-image-views", "ui-image-warnings", "ui-mobile-image-toolbar", "screen-batch",
    "screen-review-image",
  ].map(name => ({
    path: "packages/" + name + "/src/notification.ts",
    source: 'export const notification = "Mentés sikertelen"',
    reported: 'notification = "Mentés sikertelen"',
  })),
  {
    path: "apps/web/src/components/ui/button.tsx",
    source: "export default <button>Mentés</button>",
    reported: "<button>Mentés</button>",
  },
  customAttribute,
  {
    path: "apps/web/src/notification.ts",
    source: 'toast.add({ type: "error", title: "Nem sikerült menteni" })',
    reported: 'title: "Nem sikerült menteni"',
  },
  {
    path: "packages/theme-preferences/src/hooks/use-mobile.ts",
    source: 'throw new Error("Hibás képernyőméret")',
    reported: 'new Error("Hibás képernyőméret")',
  },
  {
    path: "apps/extension/src/count.ts",
    source: 'export const label = (name: string) => `Üdvözlünk, ${name}!`',
    reported: '(name: string) => `Üdvözlünk, ${name}!`',
  },
  {
    path: "apps/web/src/uppercase.tsx",
    source: "export default <button>SAVE</button>",
    reported: "<button>SAVE</button>",
  },
  {
    path: "apps/web/src/title.tsx",
    source: 'export default <button title="Megnyitás" />',
    reported: 'title="Megnyitás"',
  },
  {
    path: "apps/extension/src/placeholder.tsx",
    source: 'export default <input placeholder="Keresés" />',
    reported: 'placeholder="Keresés"',
  },
  {
    path: "apps/web/src/alt.tsx",
    source: 'export default <img alt="Előnézet" />',
    reported: 'alt="Előnézet"',
  },
  {
    path: "apps/extension/src/aria-label.tsx",
    source: 'export default <button aria-label="Bezárás" />',
    reported: 'aria-label="Bezárás"',
  },
  {
    path: "packages/i18n/src/notification.ts",
    source: 'export const notification = "Megérkezett a döntés"',
    reported: 'notification = "Megérkezett a döntés"',
  },
  {
    path: "packages/translations/src/notification.ts",
    source: 'export const notification = "Megérkezett a döntés"',
    reported: 'notification = "Megérkezett a döntés"',
  },
  {
    path: "packages/translation-catalogues/src/notification.ts",
    source: 'export const notification = "Megérkezett a döntés"',
    reported: 'notification = "Megérkezett a döntés"',
  },
]

const imports = [
  { path: "packages/desk-navigation/src/import.ts", target: "./message.test" },
  { path: "packages/review-state/src/import.ts", target: "./message.test.ts" },
  { path: "apps/web/src/import.ts", target: "./message.test" },
  { path: "apps/web/src/explicit.ts", target: "./message.test.ts" },
  { path: "apps/extension/src/import.ts", target: "./message.test.tsx" },
]
const tests = [
  { path: "apps/web/src/message.test.ts", source: 'export const label = "Mintaszöveg"' },
  { path: "apps/extension/src/message.test.tsx", source: "export default <div>Mintaszöveg</div>" },
]

let folder: string
let results: ReadonlyMap<string, ESLint.LintResult>

aroundAll(async (runSuite) => {
  await using project = await mkdtempDisposable(join(tmpdir(), "review-desk-literal-gate-"))
  folder = project.path
  await writeFile(join(folder, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      jsx: "preserve", strict: true, noEmit: true, allowImportingTsExtensions: true, types: [], lib: ["es2023"],
    },
  }))
  await writeFile(join(folder, "declarations.d.ts"), [
    'declare const toast: { add(options: { type: "error", title: string }): void }',
    "declare namespace JSX { interface Element {} interface IntrinsicElements { [name: string]: unknown } }",
    "declare function ReviewList(props: { emptyMessage: string }): JSX.Element",
  ].join("\n"))
  const consumers = imports.map(({ path, target }) => ({ path, source: `import "${target}"` }))
  const fixtures = [...literals, ...consumers, ...tests]
  for (const { path, source } of fixtures) {
    const file = join(folder, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, source)
  }
  const eslint = new ESLint({
    cwd: folder,
    overrideConfigFile: resolve(import.meta.dirname, "../../../eslint.config.mjs"),
    overrideConfig: { languageOptions: { parserOptions: { tsconfigRootDir: folder } } },
  })
  // Resolve the typed project once for the whole fixture, as the package lint command does.
  const paths = fixtures.map(({ path }) => path)
  const reports = await eslint.lintFiles(paths)
  expect(reports.map(result => result.filePath).sort()).toEqual(paths.map(path => join(folder, path)).sort())
  results = new Map(reports.map(result => [result.filePath, result]))
  await runSuite()
})

it.each(literals)("ESLint rejects the literal in $path", ({ path, reported }) => {
  expect(results.get(join(folder, path))).toMatchObject({
    filePath: join(folder, path),
    errorCount: 1,
    messages: [{ ruleId: "i18next/no-literal-string", severity: 2, line: 1, message: `disallow literal string: ${reported}` }],
  })
})

it.each(imports)("ESLint rejects a production import of $target", ({ path, target }) => {
  expect(results.get(join(folder, path))).toMatchObject({
    filePath: join(folder, path),
    errorCount: 1,
    messages: [{
      ruleId: "no-restricted-imports", severity: 2, line: 1,
      message: `'${target}' import is restricted from being used by a pattern.`,
    }],
  })
})

it.each(tests)("ESLint accepts a literal in the test itself at $path", ({ path }) => {
  expect(results.get(join(folder, path))).toMatchObject({ filePath: join(folder, path), messages: [] })
})

it("i18next-cli rejects a custom component attribute outside the default list", async () => {
  const file = join(folder, customAttribute.path)
  const result = await runLinter({
    ...configuration,
    extract: { ...configuration.extract, input: [file], output: join(folder, "i18n", i18nConfig.extract.output) },
  })
  expect(result.success).toBe(false)
  expect(result.message).toBe("Linter found 1 potential issues.")
  expect(result.files).toEqual({ [file]: [{ type: "hardcoded", line: 1, text: "Nincs több tétel" }] })
})
