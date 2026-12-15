import { readFile } from "node:fs/promises"
import { Schema } from "effect"

const GoldenSchema = Schema.Struct({
  viewport: Schema.Struct({
    width: Schema.Number,
    height: Schema.Number,
    deviceScaleFactor: Schema.Number,
  }),
  page: Schema.Struct({
    title: Schema.String,
    markSelector: Schema.String,
  }),
  panel: Schema.Struct({
    title: Schema.String,
    markHeading: Schema.String,
    noteLabel: Schema.String,
    note: Schema.String,
    assignmentHeading: Schema.String,
    assignmentDescription: Schema.String,
    sessionLabel: Schema.String,
    issueLabel: Schema.String,
    unsetLabel: Schema.String,
    submitLabel: Schema.String,
  }),
})

export type LivePageSubmitGolden = typeof GoldenSchema.Type

const decodeGolden = Schema.decodeUnknownSync(Schema.fromJsonString(GoldenSchema))

export const goldenFile = new URL("../../goldens/live-page-submit/prototype.json", import.meta.url)

export async function readGolden(): Promise<LivePageSubmitGolden> {
  return decodeGolden(await readFile(goldenFile, "utf8"))
}
