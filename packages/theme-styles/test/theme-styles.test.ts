import { fontLicenses, themeSheets } from "@easter-review-desk/theme-styles/theme-styles"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"

it("keeps test styles local to one build and includes both font notices with EggProject", () => {
  const file = join(import.meta.dirname, "../src/themes/eggproject/mapping.css")
  const shipped = { id: "eggproject", file }
  const probe = { id: "probe", file: join(import.meta.dirname, "probe.css") }
  expect(themeSheets([probe])).toEqual([shipped, probe])
  const sheets = themeSheets([])
  expect(sheets).toEqual([shipped])
  expect(readFileSync(file, "utf8")).toContain('[data-theme="eggproject"]')
  const licenses = fontLicenses(sheets)
  expect(licenses.map(({ output }) => output)).toEqual([
    "licenses/eggproject/OFL-JetBrainsMono.txt", "licenses/eggproject/OFL-Roboto.txt",
  ])
  for (const license of licenses) expect(readFileSync(license.file, "utf8")).toContain("SIL OPEN FONT LICENSE")
})
