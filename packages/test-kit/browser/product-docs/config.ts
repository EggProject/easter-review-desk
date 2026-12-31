import { config as shared } from "@easter-review-desk/browser-harness/config"
import { resolve } from "node:path"
import { Schema } from "effect"
import input from "../../config/product-docs.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const walkthrough = Schema.Struct({
  deviceScaleFactor: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
  evidencePrefix: Schema.String.check(Schema.isPattern(/^(?:\.\.\/){2}docs\/evidence\/(?:[\w-]+\/)*[\w-]+$/)),
  fitWidthPx: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThanOrEqualTo(0)),
  language: Schema.String.check(Schema.makeFilter(tag => {
    try {
      return Intl.getCanonicalLocales(tag).length === 1
    } catch {
      return "Expected a language tag"
    }
  })),
  optIn: Schema.Literal("1"),
  rendererAccessibility: Schema.Boolean,
  viewportHeight: positive,
  viewportWidth: positive,
  windowHeight: positive,
  windowWidth: positive,
}).check(Schema.makeFilter(s =>
  s.fitWidthPx < s.viewportWidth
    || "The fitted iframe must fit the viewport"))

export const decodeDocs = Schema.decodeUnknownSync(walkthrough, { onExcessProperty: "error" })
export const docs = Object.freeze(decodeDocs(input))

export function walkthroughOptions(s: typeof docs, requested: string | undefined) {
  return {
    enabled: requested === s.optIn,
    product: resolve("../../apps/extension", shared.extensionBuild),
    viewport: { width: s.viewportWidth, height: s.viewportHeight },
    fitWidthPx: s.fitWidthPx,
    scene: (name: string) => resolve(s.evidencePrefix + name + ".png"),
    args: [
      `--window-size=${String(s.windowWidth)},${String(s.windowHeight)}`,
      `--force-device-scale-factor=${String(s.deviceScaleFactor)}`,
      ...(s.rendererAccessibility ? ["--force-renderer-accessibility"] : []),
      `--lang=${s.language}`,
    ],
  }
}

export const options = walkthroughOptions(docs, process.env.REVIEW_DESK_DOCS_RUN)
