import { Schema } from "effect"
import settings from "../config.json" with { type: "json" }

const positive = Schema.Int.check(Schema.isGreaterThan(0))
const seconds = Schema.Finite.check(Schema.isGreaterThan(0))
const delay = Schema.Natural.check(Schema.isLessThanOrEqualTo(0x7fffffff))
const percent = Schema.Natural.check(Schema.isLessThanOrEqualTo(100))
const split = percent.check(Schema.isGreaterThan(0), Schema.isLessThan(100))
const panels = Schema.Struct({ firstPct: split, minPct: percent }).check(
  Schema.makeFilter(({ firstPct, minPct }) => Math.min(firstPct, 100 - firstPct) >= minPct ||
    "Both initial panels must meet their minimum"),
)
const configSchema = Schema.Struct({
  build: Schema.Struct({
    logLevel: Schema.Literals(["warn", "info"]),
  }),
  player: Schema.Struct({
    speeds: Schema.NonEmptyArray(seconds).check(Schema.isUnique()),
    autoHide: Schema.Boolean,
    disabled: Schema.Boolean,
    showTooltip: Schema.Boolean,
    tooltipSideOffset: Schema.Int,
  }),
  source: Schema.Struct({
    maxAutoResolution: Schema.Literals(["270p", "360p", "480p", "540p", "720p", "1080p", "1440p", "2160p"]),
  }),
  seek: Schema.Struct({ showTime: Schema.Boolean, showChapter: Schema.Boolean, showTooltip: Schema.Boolean }),
  playbackSpeed: Schema.Struct({ modal: Schema.Boolean, sideOffset: Schema.Int }),
  comparison: Schema.Struct({
    defaultValue: percent,
    step: percent.check(Schema.isGreaterThan(0)),
    interaction: Schema.Literals(["drag", "hover"]),
    orientation: Schema.Literals(["horizontal", "vertical"]),
  }),
  popup: Schema.Struct({ sideOffset: Schema.Int, alignOffset: Schema.Int }),
  select: Schema.Struct({ alignItemWithTrigger: Schema.Boolean }),
  capture: Schema.Struct({ availabilityMs: delay, requestMs: delay }),
  inbox: panels,
  review: Schema.Struct({ viewerPct: split, viewerMinPct: percent, sideMinPx: Schema.Natural }).check(
    Schema.makeFilter((p) => p.viewerMinPct <= p.viewerPct || "Viewer smaller than its minimum"),
  ),
  nested: panels,
  theme: Schema.Literals(["system", "light", "dark"]),
  batchWidth: Schema.Union([Schema.Literal("all"), positive]),
  reviewTab: Schema.Literals(["decision", "comments", "rounds", "facts"]),
})

const decode = Schema.decodeUnknownSync(configSchema, { onExcessProperty: "error" })

export function decodeConfig(input: unknown) {
  const value = decode(input)
  Object.freeze(value.player.speeds)
  for (const section of Object.values(value)) Object.freeze(section)
  return Object.freeze(value)
}

export const config = decodeConfig(settings)
