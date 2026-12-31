import { Schema } from "effect"

// Strict decoding keeps a branch from dropping another branch's target or payload.
export const mcpParseOptions = { onExcessProperty: "error", errors: "all" } as const

export { Timestamp } from "@easter-review-desk/domain-schemas/timestamp"

const archivePattern = /^(?![A-Za-z]:|\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\\u0000]+$/
export const ArchivePath = Schema.String.check(Schema.isPattern(archivePattern))

const zipPattern = /\.zip$/i
export const LocalMediaPath = Schema.String.check(Schema.makeFilter(
  (value) => !zipPattern.test(value),
  { expected: "a local media path", toJsonSchema: () => ({ not: { pattern: "\\.[zZ][iI][pP]$" } }) },
))
