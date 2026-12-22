import { themeConfig } from "@easter-review-desk/theme/config"
import { Schema } from "effect"
import input from "../../config/theme-screens.json" with { type: "json" }

const digest = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const schema = Schema.Struct({
  probe: Schema.Struct({
    id: Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/), Schema.makeFilter(id =>
      !themeConfig.themes.some(theme => theme.id === id))),
    file: Schema.String.check(Schema.isPattern(/^packages\/test-kit\/fixtures\/theme-screens\/[a-z][a-z0-9-]*\.css$/)),
  }),
  geistFaces: Schema.Struct({
    "geist-cyrillic-ext-wght-normal": digest,
    "geist-cyrillic-wght-normal": digest,
    "geist-latin-ext-wght-normal": digest,
    "geist-latin-wght-normal": digest,
    "geist-vietnamese-wght-normal": digest,
  }),
  bootEvidence: Schema.String.check(Schema.isPattern(/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/)),
  platform: Schema.Literal("linux-arm64"),
  themes: Schema.NonEmptyArray(Schema.String).check(Schema.makeFilter((names) =>
    new Set(names).size === names.length && names.every((name) => themeConfig.themes.some(({ id }) => id === name)))),
  rasterFlag: Schema.Literal("--disable-partial-raster"),
  darkModeFlag: Schema.Literal("--force-dark-mode"),
  narrowWidth: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
  captureAttempts: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(1)),
  maskColor: Schema.String.check(Schema.isPattern(/^#[a-f0-9]{6}$/i)),
  masks: Schema.Struct({ hozzajarulas: Schema.NonEmptyArray(Schema.NonEmptyString) }),
})

export const decodeScreens = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const settings = decodeScreens(input)
Object.freeze(settings.geistFaces)
