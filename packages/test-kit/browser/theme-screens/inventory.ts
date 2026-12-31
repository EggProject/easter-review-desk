import { desktop, flows as extension, pngSize, viewport } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { suite as live } from "../live-page-marks/config.ts"
import { flows } from "@easter-review-desk/test-fixtures/browser/review-flows/config"

// Keep the list independent of the drivers. Removing a scene must not shorten the expected set.
const groups = [
  [desktop, [
    "nyelvvalaszto-zarva", "nyelvvalaszto-nyitva",
    "varakozok", "temavalaszto", "dontesek", "dontes-reszlet", "kereso", "parancspaletta", "elhagyas", "billentyusugo",
    "nem-talalhato", "html-nem-elerheto", "munkamenet-hiba", "hibaertesites", "belepes", "kulcskezeles", "hozzajarulas",
    "keret-ures", "keret-sajat", "keret-media", "keret-meta",
    "keppar", "keppar-huzo", "keppar-kulonbseg", "figyelmeztetes", "jeloles-szin",
    "valtozatok", "valtozatok-nagyitas", "jeloles-valtozat", "szoveg", "jeloles-szoveg", "video",
    "sorozat", "sorozat-atnezett", "sorozat-teljes", "sorozat-rendben-kerdes", "jeloles-sorozat",
    "html", "html-ket-allapot", "html-valtozatok",
  ]],
  [{ width: viewport.width * live.scale, height: viewport.height * live.scale }, ["beallitasok", "beallitasok-kulccsal"]],
  [pngSize(flows.mobile), ["keppar-mobil"]],
  [pngSize(flows.stacked), ["decision-stacked", "html-decision-stacked", "jeloles-html", "jeloles-html-kep"]],
  [pngSize(extension.submissions), ["bekuldesek", "bekuldesek-hozzarendeles"]],
  [{ width: live.panelWidth * live.scale, height: live.height * live.scale },
    ["oldalpanel-ures", "bovitmeny-elo-oldal", "oldalpanel-hiba"]],
  [{ width: (live.width - live.panelWidth) * live.scale, height: live.height * live.scale }, ["bovitmeny-jeloles-kep"]],
] as const

export function inventory(folders: readonly string[]) {
  return folders.flatMap((folder) => groups.flatMap(([size, names]) =>
    names.map((name) => ({ path: `${folder}/${name}.png`, size }))))
}

const header = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")

export function dimensions(png: Buffer) {
  if (png.length < 33 || !png.subarray(0, header.length).equals(header)) throw new Error("Missing PNG IHDR")
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}
