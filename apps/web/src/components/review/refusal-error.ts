import { Option, Schema } from "effect"

const RefusalBody = Schema.Struct({
  message: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  reason: Schema.optional(Schema.String),
})

const decodeRefusalBody = Schema.decodeUnknownOption(
  Schema.fromJsonString(RefusalBody)
)

const subjects = {
  decision: "A döntést",
  comment: "A megjegyzést",
  mark: "A jelölést",
  "mark-delete": "A jelölés törlését",
} as const

export type RefusalSubject = keyof typeof subjects

function nonBlank(value: string | undefined): string | undefined {
  return value !== undefined && value.trim() !== "" ? value : undefined
}

export async function refusalError(
  subject: RefusalSubject,
  response: Response
): Promise<Error> {
  const body = decodeRefusalBody(await response.text())
  const reason = Option.isSome(body)
    ? (nonBlank(body.value.message) ??
      nonBlank(body.value.error) ??
      nonBlank(body.value.reason))
    : undefined
  const status = String(response.status)
  return new Error(
    reason === undefined
      ? `${subjects[subject]} a szerver elutasította (${status})`
      : `${subjects[subject]} a szerver elutasította: ${reason} (${status})`
  )
}
