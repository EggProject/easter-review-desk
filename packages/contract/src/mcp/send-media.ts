import { Schema, Struct } from "effect"
import { Frame, HtmlBundle, HtmlPane, Shot, Side } from "../domain/media.ts"
import { Option } from "../domain/review.ts"
import { ArchivePath } from "./wire-values.ts"

const shot = Schema.Struct({ src: ArchivePath, width: Schema.Int, commit: Shot.fields.commit })
const side = { ...Struct.pick(Side.fields, ["id", "label"]), shots: Schema.Array(shot) }
export const FirstSide = Schema.Struct({ ...side, id: Schema.Literal("a") })
export const SecondSide = Schema.Struct({ ...side, id: Schema.Literal("b") })
export const SingleSide = Schema.Struct({ ...side, shots: Schema.Tuple([shot]) })

const bundle = Schema.Struct({
  flavor: HtmlBundle.fields.flavor,
  folder: ArchivePath,
  entry: ArchivePath,
  widths: Schema.Array(Schema.Int),
})
export const SendOption = Schema.Struct({
  ...Struct.pick(Option.fields, ["id", "label", "description", "recommended"]),
  shot: Schema.optionalKey(shot),
  bundle: Schema.optionalKey(bundle),
}).check(Schema.makeFilter((option) =>
  option.shot === undefined || option.bundle === undefined ||
  { path: ["bundle"], issue: "An option can name either a picture or an HTML bundle" },
  { toJsonSchema: () => ({ not: { required: ["shot", "bundle"] } }) },
))
export type SendOption = typeof SendOption.Type

export const SendFrame = Schema.Struct({
  ...Struct.pick(Frame.fields, ["id", "page"]),
  shot: Schema.Struct(Struct.pick(shot.fields, ["src", "width"])),
})
const pane = Schema.Struct({
  ...Struct.pick(HtmlPane.fields, ["id", "label"]),
  folder: ArchivePath,
  entry: ArchivePath,
})
export const SendHtml = Schema.Struct({
  flavor: bundle.fields.flavor,
  panes: Schema.Tuple([pane, Schema.optionalKey(pane)]),
  widths: bundle.fields.widths,
})
