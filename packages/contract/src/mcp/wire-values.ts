import { Schema } from "effect"

// Strict decoding keeps a branch from dropping another branch's target or payload.
export const mcpParseOptions = { onExcessProperty: "error", errors: "all" } as const

const dateTimePattern = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/
export const Timestamp = Schema.String.check(
  Schema.isPattern(dateTimePattern),
  Schema.makeFilter((value) => {
    const date = value.slice(0, 10)
    return Number.isFinite(Date.parse(value)) && new Date(date).toISOString().startsWith(date)
  }, { expected: "a valid ISO timestamp", toJsonSchema: () => ({ format: "date-time" }) }),
)

const archivePattern = /^(?![A-Za-z]:|\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\\u0000]+$/
export const ArchivePath = Schema.String.check(Schema.isPattern(archivePattern))

const zipPattern = /\.zip$/i
export const LocalMediaPath = Schema.String.check(Schema.makeFilter(
  (value) => !zipPattern.test(value),
  { expected: "a local media path", toJsonSchema: () => ({ not: { pattern: "\\.[zZ][iI][pP]$" } }) },
))
