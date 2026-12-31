import { Schema, Struct } from "effect"
import { Frame, HtmlBundle, HtmlPane, Shot, Side } from "@easter-review-desk/domain-schemas/media"
import { htmlPaneCount, Option } from "@easter-review-desk/domain-schemas/review"
import { ArchivePath } from "./wire-values.ts"

export const SendShot = Schema.Struct({ src: ArchivePath, width: Schema.Int, commit: Shot.fields.commit })
export const toUploadImage = ({ src, width, commit }: typeof SendShot.Type) => ({ path: src, width, commit })

const side = { ...Struct.pick(Side.fields, ["id", "label"]), shots: Schema.Array(SendShot) }
export const FirstSide = Schema.Struct({ ...side, id: Schema.Literal("a") })
export const SecondSide = Schema.Struct({ ...side, id: Schema.Literal("b") })
export const SingleSide = Schema.Struct({ ...side, shots: Schema.Tuple([SendShot]) })

const bundle = Schema.Struct({
  flavor: HtmlBundle.fields.flavor,
  folder: ArchivePath,
  entry: ArchivePath,
  widths: Schema.Array(Schema.Int),
})
const option = Schema.Struct({
  ...Struct.pick(Option.fields, ["id", "label", "description", "recommended"]),
  shot: Schema.optionalKey(SendShot),
  bundle: Schema.optionalKey(bundle),
})
export const SendOption = option.check(Schema.makeFilter((option) =>
  option.shot === undefined || option.bundle === undefined ||
  { path: ["bundle"], issue: "An option can name either a picture or an HTML bundle" },
  { toJsonSchema: () => ({ not: { required: ["shot", "bundle"] } }) },
))
export type SendOption = typeof SendOption.Type

export const SendVariantOption = option.check(Schema.makeFilter(({ shot, bundle }) =>
  (shot === undefined) !== (bundle === undefined) ||
  { path: ["bundle"], issue: "Expected exactly one picture or HTML bundle" },
  { toJsonSchema: () => ({ oneOf: [{ required: ["shot"] }, { required: ["bundle"] }] }) },
))

export const SendFrame = Schema.Struct({
  ...Struct.pick(Frame.fields, ["id", "page"]),
  shot: Schema.Struct(Struct.pick(SendShot.fields, ["src", "width"])),
})
const pane = Schema.Struct({
  ...Struct.pick(HtmlPane.fields, ["id", "label"]),
  folder: ArchivePath,
  entry: ArchivePath,
})
export const SendHtml = Schema.Struct({
  flavor: bundle.fields.flavor,
  panes: Schema.Tuple([pane, Schema.optionalKey(pane)]).check(htmlPaneCount),
  widths: bundle.fields.widths,
})
