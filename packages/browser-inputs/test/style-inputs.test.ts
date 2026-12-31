import { expect, it } from "@effect/vitest"
import { styleImports } from "../../../.github/scripts/affected/style-inputs.ts"

it("resolves quoted imports and plugins across CSS comments", () => {
  const sheet = [
    '/* @plugin "ignored" */ @import /* local */ "theme.css";',
    "@IMPORT 'library'; @plugin /* package */ 'typography';",
    '@source "../pages/*.html"; .label { content: "url(example.svg)"; }',
  ].join("\n")
  expect(styleImports(sheet, path => path === "theme.css")).toEqual(["./theme.css", "library", "typography"])
})

it("keeps local URL paths, stripped of query and fragment, once in source order", () => {
  const sheet = [
    '@import /* theme */ url( "folder/theme(2).css?inline#main" );',
    'a { background: URL( image.svg#icon ), url("image.svg?other"), url(../asset.png); }',
    'b { background: url(@/image.svg), url("@easter-review-desk/theme/icon.svg"); }',
  ].join("\n")
  expect(styleImports(sheet, () => false)).toEqual([
    "./folder/theme(2).css", "./image.svg", "../asset.png", "@/image.svg", "@easter-review-desk/theme/icon.svg",
  ])
})

it("ignores external URLs, empty references, fragments and unfinished comments", () => {
  const sheet = 'a { background: url(/root), url(https://example.test/a), url(data:image/png,abc), url(""), url(#mask); }' +
    '/* @import "absent";'
  expect(styleImports(sheet, () => true)).toEqual([])
})
