import { evidenceRoot, parity, pngSize, viewport } from "./config.ts"
import { join } from "node:path"
import { globSync, readFileSync } from "node:fs"
import { expect, test } from "@playwright/test"
import { pixels } from "./shared/compare.ts"

const root = evidenceRoot
function dimensions(view: typeof viewport) {
  const { width, height } = pngSize(view)
  return [width, height].join("x")
}

function pairs(branch: string, names: string[], reference = dimensions(viewport), result = reference) {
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
  ...pairs("ordinary-viewers", ["keppar-mobil"], dimensions(parity.mobile)),
  ...pairs("batch", [
    "sorozat", "sorozat-atnezett", "sorozat-teljes", "sorozat-rendben-kerdes", "jeloles-sorozat",
  ]),
  ...pairs("html-extension", ["html", "html-ket-allapot", "html-valtozatok", "bovitmeny-elo-oldal"]),
  ...pairs("html-extension", ["jeloles-html", "jeloles-html-kep"], dimensions(parity.stacked)),
  ...pairs("html-extension", ["bekuldesek", "bekuldesek-hozzarendeles"], dimensions(parity.submissions)),
  ...pairs("html-extension", ["bovitmeny-jeloles-kep"], "390x699", "390x910"),
  "ordinary-viewers/decision-stacked.png " + dimensions(parity.stacked),
  "html-extension/decision-stacked.png " + dimensions(parity.stacked),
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

const history = "html-extension/decision-stacked.png " + dimensions(parity.stacked)
const others = manifest.filter((entry) => entry !== history)
for (const [fault, outputs] of Object.entries({
  missing: others,
  duplicate: [...manifest, history],
  orphan: [...manifest, "batch/result/extra.png " + dimensions(viewport)],
  "wrong size": [...others, "html-extension/decision-stacked.png " + dimensions(viewport)],
})) {
  test(`scene manifest rejects ${fault}`, () => {
    expect(() => { verify(outputs) }).toThrow(/toEqual/)
  })
}
