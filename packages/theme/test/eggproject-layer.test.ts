import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { expect, it } from "vitest"

const skill = new URL("../../../.agents/skills/eggproject-design/", import.meta.url)
const theme = new URL("../../theme-styles/src/themes/eggproject/", import.meta.url)
const modules = [
  "colors", "typography", "spacing", "breakpoints", "radius", "elevation", "motion",
  "theme-light", "theme-dark", "theme-auto", "theme-toggle",
].map(name => name + ".css")
const fonts = "assets/fonts/"

function css(root: URL, path: string) {
  return readFileSync(new URL(path, root), "utf8").replaceAll(/\/\*.*?\*\//gs, "").trim()
}

it("loads every skill module once, in cascade order, using inlineable imports", () => {
  const paths = [fonts + "fonts.css", ...modules.map(name => "./tokens/" + name)]
  for (const root of [skill, theme]) {
    expect(readdirSync(new URL("tokens/", root)).sort()).toEqual(modules.toSorted())
    const imports = paths.map(path => root === skill ? `@import url('${path}');` : `@import "${path.startsWith("./") ? path : "./" + path}";`)
    expect(css(root, "colors_and_type.css").split(/\n+/)).toEqual(imports)
  }
  expect(css(theme, "mapping.css").split("\n")[0]).toBe('@import "./colors_and_type.css";')
})

// Rewrite only the approved selectors. Compare the entire remaining stylesheet,
// preserving declaration order, duplicate properties, media queries and values.
function scoped(name: string) {
  const source = css(skill, "tokens/" + name)
  const scope = '[data-theme="eggproject"]'
  if (name === "theme-light.css") return source.replace(":root", scope)
  if (name === "typography.css") {
    const headings = ["h1 em", "h2 em", "h3 em", "h4 em"]
    return source.replace(headings.join(", "), headings.map(selector => scope + " " + selector).join(",\n"))
  }
  if (name !== "theme-dark.css" && name !== "theme-toggle.css" && name !== "theme-auto.css") return source
  return source
    .replaceAll('[data-theme="auto"]', scope + ":not([data-mode])")
    .replaceAll(/^\[data-theme="dark"\](.*?)(?=\s*\{)/gm, (_, suffix: string) => {
      const dark = '[data-mode="dark"]' + suffix
      return scope + dark + ",\n" + scope + " " + dark
    })
}

for (const name of modules) {
  it("preserves the skill rules in " + name, () => {
    expect(css(theme, "tokens/" + name)).toBe(scoped(name))
  })
}

function sha256(bytes: Buffer | string) {
  return createHash("sha256").update(bytes).digest("hex")
}

// Google Fonts ofl/{roboto,jetbrainsmono}/OFL.txt, excluding trailing spaces on each line.
const licenses = {
  "OFL-Roboto.txt": "ee94f8704aa81e9a3bf4271e8320e99d975a3ee08ea45a088b494b918476ec12",
  "OFL-JetBrainsMono.txt": "b2fe5e8987594e9ffd1d2ca52a2f5d73eb8335243893c5d6254b5ad69269591d",
}

it("preserves the local font faces, URLs and bytes of both font families", () => {
  const faces = css(skill, fonts + "fonts.css")
  expect(css(theme, fonts + "fonts.css")).toBe(faces)
  const files = Array.from(faces.matchAll(/(?<=url\(\.\/)[\w-]+\.woff2(?=\))/g), match => match[0])
  expect(files).toHaveLength(20)
  const assets = [...files, "fonts.css"]
  expect(readdirSync(new URL(fonts, skill)).sort()).toEqual(assets.toSorted())
  expect(readdirSync(new URL(fonts, theme)).sort()).toEqual([...assets, ...Object.keys(licenses)].sort())
  for (const file of files) {
    const path = fonts + file
    expect(sha256(readFileSync(new URL(path, theme))), path).toBe(sha256(readFileSync(new URL(path, skill))))
  }
})

it("includes the upstream copyright and full OFL text for each family", () => {
  for (const [file, digest] of Object.entries(licenses)) {
    const text = readFileSync(new URL(fonts + file, theme), "utf8")
    expect(sha256(text.replaceAll(/[ \t]+$/gm, "")), file).toBe(digest)
  }
})
