import { readFile } from "node:fs/promises"
import { Schema } from "effect"

const Viewport = Schema.Struct({
  width: Schema.Number,
  height: Schema.Number,
  deviceScaleFactor: Schema.Number,
})
const ScreenReference = Schema.Struct({
  header: Schema.String,
  activeMenu: Schema.String,
})
const SelectedAfterJ = Schema.Struct({
  title: Schema.String,
  question: Schema.String,
})
const WaitingSample = Schema.Struct({
  title: Schema.String,
  question: Schema.String,
  issueKey: Schema.String,
  sessionId: Schema.String,
  color: Schema.Number,
})
const DecisionSample = Schema.Struct({
  title: Schema.String,
  question: Schema.String,
  issueKey: Schema.String,
  sessionId: Schema.String,
  outcome: Schema.Literals(["accepted", "accepted-with-changes", "rejected"]),
  optionId: Schema.optionalKey(Schema.String),
  note: Schema.String,
})
const SubmissionSample = Schema.Struct({
  pageTitle: Schema.String,
  pageUrl: Schema.String,
  note: Schema.String,
  color: Schema.Number,
  assigned: Schema.optionalKey(Schema.Boolean),
  issueKey: Schema.optionalKey(Schema.String),
  sessionId: Schema.optionalKey(Schema.String),
})
const ReferenceGolden = Schema.Struct({
  recordedWith: Schema.String,
  viewport: Viewport,
  shell: Schema.Struct({
    menuLabels: Schema.Array(Schema.String),
    screens: Schema.Struct({
      inbox: ScreenReference,
      decisions: ScreenReference,
      submissions: ScreenReference,
    }),
  }),
  inbox: Schema.Struct({
    selectedIndexAfterJ: Schema.Number,
    itemBackLabel: Schema.String,
    selectedAfterJ: SelectedAfterJ,
    preview: SelectedAfterJ,
    layout: Schema.Struct({
      listAndPreview: Schema.Boolean,
      listBeforePreview: Schema.Boolean,
    }),
  }),
  decisions: Schema.Struct({
    sectionLabel: Schema.String,
    columns: Schema.Array(Schema.String),
    toolbar: Schema.Struct({
      searchPlaceholder: Schema.String,
      issueLabel: Schema.String,
      outcomeGroup: Schema.String,
      outcomes: Schema.Array(Schema.String),
    }),
    rowCount: Schema.Number,
  }),
  submissions: Schema.Struct({
    heading: Schema.String,
    groups: Schema.Array(Schema.String),
    groupHeadings: Schema.Array(Schema.String),
    cardCount: Schema.Number,
  }),
  samples: Schema.Struct({
    waiting: Schema.Array(WaitingSample),
    decisions: Schema.Array(DecisionSample),
    submissions: Schema.Array(SubmissionSample),
  }),
})
export type ReferenceGolden = typeof ReferenceGolden.Type

const decodeGolden = Schema.decodeUnknownSync(ReferenceGolden)
const goldenFile = new URL("../../goldens/app-routes/prototype.json", import.meta.url)

export async function loadReferenceGolden(): Promise<ReferenceGolden> {
  return decodeGolden(JSON.parse(await readFile(goldenFile, "utf8")))
}
