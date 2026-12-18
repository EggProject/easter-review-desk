import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "@playwright/test"
import { pixels } from "./shared/compare.ts"

const root = join(import.meta.dirname, "../../../../docs/evidence/issue-83")

function pairs(branch: string, names: string[], reference = "2880x1800", result = reference) {
  return names.flatMap((name) => [
    `${branch}/reference/${name}.png ${reference}`,
    `${branch}/result/${name}.png ${result}`,
  ])
}

const manifest = [
  ...pairs("shell-navigation", ["varakozok", "varakozok-sotet", "kereso", "dontesek", "dontes-reszlet"]),
  ...pairs("ordinary-viewers", [
    "keppar", "keppar-huzo", "keppar-kulonbseg", "figyelmeztetes", "jeloles-szin", "valtozatok",
    "valtozatok-nagyitas", "jeloles-valtozat", "szoveg", "jeloles-szoveg", "video",
  ]),
  ...pairs("ordinary-viewers", ["keppar-mobil"], "780x1688"),
  ...pairs("batch", [
    "sorozat", "sorozat-atnezett", "sorozat-teljes", "sorozat-rendben-kerdes", "jeloles-sorozat",
  ]),
  ...pairs("html-extension", ["html", "html-ket-allapot", "html-valtozatok", "bovitmeny-elo-oldal"]),
  ...pairs("html-extension", ["jeloles-html", "jeloles-html-kep"], "2880x3120"),
  ...pairs("html-extension", ["bekuldesek", "bekuldesek-hozzarendeles"], "2880x2200"),
  ...pairs("html-extension", ["bovitmeny-jeloles-kep"], "390x699", "390x910"),
  "ordinary-viewers/decision-stacked.png 2880x3120",
  "html-extension/decision-stacked.png 2880x3120",
].sort()

function verify(outputs: string[]) {
  expect(outputs.toSorted()).toEqual(manifest)
}

test("scene manifest covers all 31 pairs and both histories", () => {
  const paths = globSync("**/*.png", { cwd: root, exclude: ["html-extension/revealed-control/html-valtozatok.png"] })
  verify(paths.map((path) => {
    const { width, height } = pixels(readFileSync(join(root, path)))
    return `${path} ${String(width)}x${String(height)}`
  }))
})

const history = "html-extension/decision-stacked.png 2880x3120"
const others = manifest.filter((entry) => entry !== history)
for (const [fault, outputs] of Object.entries({
  missing: others,
  duplicate: [...manifest, history],
  orphan: [...manifest, "batch/result/extra.png 2880x1800"],
  "wrong size": [...others, "html-extension/decision-stacked.png 2880x1800"],
})) {
  test(`scene manifest rejects ${fault}`, () => {
    expect(() => { verify(outputs) }).toThrow(/toEqual/)
  })
}
