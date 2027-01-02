import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { expect, it } from "vitest"
import { applicationLiterals, scanLiterals } from "@easter-review-desk/theme-registry/check/literals"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"

const strip = "apps/web/src/components/review/image/image-views.tsx"
const { exceptions } = themeConfig.literalGate

it("permits exactly one colour outside the themes, the white difference strip", () => {
  expect(exceptions).toMatchObject([{ path: strip, literal: "bg-white" }])
  const root = resolve(import.meta.dirname, "../../..")
  const hits = applicationLiterals(root)
  expect(hits, hits.map(hit => `${hit.path}:${String(hit.line)}:${String(hit.column)} ${hit.literal}`).join("\n"))
    .toMatchObject(exceptions.map(({ path, literal }) => ({ path, literal })))

  // Moving the only match elsewhere in the same file must fail too.
  const source = readFileSync(join(root, strip), "utf8")
  const tag = source.match(/<div\s[^>]*data-testid="image-difference-strip"[^>]*>/)?.[0]
  expect(tag?.match(/className="([^"]*)"/)?.[1]?.split(/\s+/)).toContain("bg-white")
})

it.each([
  ["#fff", "#fff"],
  ["#AbC9", "#AbC9"],
  ["#1234ef", "#1234ef"],
  ["#FFEEDD88", "#FFEEDD88"],
  ["rgb(0 0 0 / 15%)", "rgb("],
  ["rgba(0,0,0,0.2)", "rgba("],
  ["hsl(35 15% 50%)", "hsl("],
  ["hsla(32,5%,7%,0.6)", "hsla("],
  ["hwb(180 25% 80%)", "hwb("],
  ["LAB(70% 20 30)", "LAB("],
  ["lch(90 70 40)", "lch("],
  ["oklab(0.7 0 0)", "oklab("],
  ["oklch(0.5 0.1 15)", "oklch("],
  ["color(display-p3 1 1 0)", "color("],
  ["color-mix(in srgb, white 50%, var(--card))", "white"],
  ["var(--foreground, rebeccapurple)", "rebeccapurple"],
  ["linear-gradient(transparent, LightSlateGrey)", "LightSlateGrey"],
  ["var(--color-rose-300)", "--color-rose-300"],
  ["bg-black/10", "bg-black/10"],
  ["dark:hover:text-red-500", "text-red-500"],
  ["before:bg-white!", "bg-white!"],
  ["from-black/80", "from-black/80"],
  ["via-mauve-950", "via-mauve-950"],
  ["[&>svg]:stroke-olive-50/25", "stroke-olive-50/25"],
  ["focus:ring-offset-amber-400", "ring-offset-amber-400"],
  ["border-t-mist-300", "border-t-mist-300"],
  ["text-shadow-taupe-400/50", "text-shadow-taupe-400/50"],
  ["bg-[#fff]", "#fff"],
  ["shadow-[0_1px_3px_darkblue]", "darkblue"],
  ["[background:color-mix(in_srgb,_black,_var(--card))]", "black"],
])("reports %s in an application string", (value, literal) => {
  expect(scanLiterals("app.ts", `const value = "${value}"`).map(hit => hit.literal)).toEqual([literal])
})

it("keeps utility positions even when strings contain no colours", () => {
  const path = "tools.tsx"
  const source = 'const item = "bg-card"\n// bg-white\n<div className="text-blue-500" />'
  expect(scanLiterals(path, source)).toEqual([
    { path, line: 2, column: 4, literal: "bg-white" },
    { path, line: 3, column: 17, literal: "text-blue-500" },
  ])
})

it("detects escaped colours and template fragments at the original locations", () => {
  const path = "tools.ts"
  expect(scanLiterals(path, '"\\u0072ed"')).toEqual([{ path, line: 1, column: 2, literal: "red" }])
  expect(scanLiterals(path, '`before ${value}red`')).toEqual([{ path, line: 1, column: 17, literal: "red" }])
  expect(scanLiterals(path, 'const label = "not-a-red"')).toEqual([])
})

it("finds independent colours in JSX, templates, CSS, SVG and metadata", () => {
  expect(scanLiterals("card.tsx", `
    <svg fill="red" style={{ color: "blue" }}>
      <path stroke={\`var(--line, \${selected ? "green" : "purple"})\`} />
    </svg>
  `).map(hit => hit.literal)).toEqual(["red", "blue", "green", "purple"])
  expect(scanLiterals("ui.ts", "const css = \`background: \${bg}; border: 1px solid red\`")
    .map(hit => hit.literal)).toEqual(["red"])
  expect(scanLiterals("ui.css", "/* white */\n.a { color: #fed; background: black }")).toEqual([
    { path: "ui.css", line: 2, column: 13, literal: "#fed" },
    { path: "ui.css", line: 2, column: 31, literal: "black" },
  ])
  expect(scanLiterals("index.html", '<meta name="theme-color" content="#123456">').map(hit => hit.literal)).toEqual(["#123456"])
})

it.each([
  ["mixed.css", "/* white\r\n<!-- red --> blue */\n#fed/* black */navy", [[3, 1, "#fed"], [3, 16, "navy"]]],
  ["mixed.html", "<!-- black /* red */\r\nwhite -->blue<!-- purple -->red", [[2, 10, "blue"], [2, 29, "red"]]],
  ["open.css", "/* white <!-- blue --> red /* black", [[1, 4, "white"], [1, 24, "red"], [1, 31, "black"]]],
  ["open.html", "<!-- white /* blue */ red <!-- black", [[1, 6, "white"], [1, 23, "red"], [1, 32, "black"]]],
  ["offset.html", "<!---->/*💡*/#abc<!-- tail", [[1, 14, "#abc"]]],
  ["utilities.css", "/* bg-white */green<!-- text-red-500 -->blue", [
    [1, 4, "bg-white"], [1, 15, "green"], [1, 25, "text-red-500"], [1, 41, "blue"],
  ]],
] as const)("preserves literal positions around comments in %s", (path, source, expected) => {
  expect(scanLiterals(path, source).map(hit => [hit.line, hit.column, hit.literal])).toEqual(expected)
})

it("finds classes in plain text and checks colour values even beside marker data", () => {
  expect(scanLiterals("app.tsx", `
    // dark:bg-slate-950
    const mark: MarkColor = "red"
    const style = { color: "red", backgroundColor: "#fff" }
    const panel = <code>bg-white</code>
  `).map(hit => hit.literal)).toEqual(["bg-slate-950", "red", "#fff", "bg-white"])
})

it("recognizes translated marker options and their expected labels", () => {
  expect(scanLiterals("web.ts", `
    function markColors(t) {
      return [{ color: "red", name: t("editors.mark.red") }]
    }
  `)).toEqual([])
  expect(scanLiterals("panel.tsx", `
    const markColors = [{ value: "green", label: t("mark.green"), swatch: "bg-mark-green" }]
  `)).toEqual([])
  expect(scanLiterals("web.test.ts", `
    expect(markColors(t)).toEqual([{ color: "blue", name: "Kék" }, { color: "blue", name: "Blue" }])
  `)).toEqual([])
})

it("keeps checking styles, raw labels and unrelated keys beside marker options", () => {
  expect(scanLiterals("panel.tsx", `
    const markColors = [
      { value: "red", label: t("mark.red"), swatch: "blue", style: { color: "green" } },
      { value: "green", label: t("mark.blue"), swatch: "bg-red-500" },
      { value: "yellow", label: t("red") },
      { value: "purple", label: t("mark.purple", "red") },
      { value: "red", label: "Red" }
    ]
    const style = { color: t("mark.red"), background: "editors.mark.blue" }
  `).map(hit => hit.literal)).toEqual(["blue", "green", "blue", "bg-red-500", "red", "red", "Red", "red", "blue"])
  expect(scanLiterals("web.test.ts", `
    expect(markColors(t)).toEqual([{ color: "blue", name: "Red", background: "blue" }])
    expect(other(t)).toEqual([{ color: "red", name: "Red" }])
    function styles(t) { return [{ color: "purple", name: t("editors.mark.purple") }] }
  `).map(hit => hit.literal)).toEqual(["Red", "blue", "red", "Red", "purple", "purple"])
  expect(scanLiterals("web.ts", `
    function markColors(t) {
      return [
        { color: "red" },
        { color: "blue", name: t("mark.blue") },
        { color: "white", name: t("editors.mark.white") },
        { color: "green", name: t("editors.mark.green"), fill: "green" }
      ]
    }
  `).map(hit => hit.literal)).toEqual(["red", "blue", "blue", "white", "white", "green"])
})

it("allows theme roles, mark tokens, alpha, inheritance and transparent or current colours", () => {
  expect(scanLiterals("page.css", `
    .card { color: currentColor; border-color: transparent; background: color-mix(in oklab, var(--card), transparent) }
    .mark { @apply text-current fill-inherit border-transparent bg-mark-red text-mark-blue-foreground bg-primary/75; }
    .button { @apply outline-ring hover:ring-ring/50 stroke-(--mark-yellow) dark:bg-input/30; }
  `)).toEqual([])
  expect(scanLiterals("page.tsx", `
    // A red mark does not imply a literal red background.
    const mark: MarkColor = "red"
    const markColors = [{ color: "blue", name: "Kék" }]
    const style = { color: "var(--mark-blue)" }
  `)).toEqual([])
})

it("scans client and package sources and the web entry point, including repeated uses in one file", () => {
  const root = mkdtempSync(join(tmpdir(), "theme-literals-"))
  try {
    const paths = [
      "apps/web/index.html", strip, "apps/web/src/index.css", "apps/web/src/config.test.ts",
      "packages/review-state/src/lib/mark-colors.ts", "packages/review-state/src/mark-colors.css",
      "packages/desk-navigation/src/history.ts", "packages/theme-boot/src/splash.html",
      "packages/theme-boot/src/splash/main.ts", "packages/theme-preferences/src/components/theme-provider.tsx",
      "packages/theme-registry/src/config.ts", "packages/theme-styles/src/base.css",
      "packages/screen-batch/src/batch.css", "packages/screen-review-image/src/review-image.ts",
      "packages/ui-button/src/button.css", "packages/ui-dialog/src/dialog.ts",
      "packages/ui-dropdown-menu/src/dropdown-menu.css", "packages/ui-card/src/card.ts",
      "packages/chrome-integration/src/chrome-integration.ts", "packages/extension-sign-in/src/preferences/language.ts",
      "packages/page-capture/src/live/capture/overlay.ts", "packages/tab-drafts/src/tab-draft.ts",
      "packages/extension-mark-card/src/mark-card.css",
      "packages/extension-options/src/options.css",
      "packages/extension-panel/src/panel.css",
      "packages/extension-submit-feedback/src/submit-feedback.css",
      "packages/extension-target-select/src/target-select.css",
      "apps/extension/src/entrypoints/options/index.html", "apps/extension/src/panel.tsx",
    ]
    const palettes = ["packages/theme-styles/src/themes/example.css", "packages/theme-boot/src/splash.css"]
    for (const path of [...paths, ...palettes, "apps/web/public/index.html", "apps/extension/src/data.json", "packages/review-state/test/config.test.ts"]) {
      mkdirSync(dirname(join(root, path)), { recursive: true })
      const text = path === strip ? '"bg-white bg-white"' : '"bg-white"'
      writeFileSync(join(root, path), text)
    }
    const hits = applicationLiterals(root)
    expect(hits.map(hit => hit.path)).toEqual([...paths, strip].sort())
    expect(hits.map(hit => hit.literal)).toEqual(paths.concat(strip).map(() => "bg-white"))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
