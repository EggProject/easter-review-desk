import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import { Schema } from "effect"

type Selection = Pick<Submission, "sessionId" | "issueKey">
type TargetSource = { readonly sessionId: string | null; readonly issueKey: string | null }

export const isKnownValue = Schema.is(Schema.NonEmptyString)

const collator = new Intl.Collator("hu", { numeric: true, sensitivity: "base" })
const compareValues = (left: string, right: string) =>
  collator.compare(left, right) || (left < right ? -1 : left > right ? 1 : 0)

const knownValues = (values: ReadonlyArray<string | null>) =>
  [...new Set(values.filter(isKnownValue))].sort(compareValues)

export function sharedTargets(records: ReadonlyArray<TargetSource>) {
  return {
    sessions: knownValues(records.map(({ sessionId }) => sessionId)).map((id) => ({ id, folder: "" })),
    issues: knownValues(records.map(({ issueKey }) => issueKey)).map((key) => ({ key, title: "" })),
  }
}

type Access = "desk" | "assignment" | ReturnType<typeof sharedTargets>

export function checkTargets({ sessionId, issueKey }: Selection, access: Access) {
  if ((sessionId !== undefined && !isKnownValue(sessionId)) ||
    (issueKey !== undefined && !isKnownValue(issueKey))) return "invalid"
  if (sessionId === undefined && issueKey === undefined) return access === "assignment" ? "invalid" : "allowed"
  if (access === "desk" || access === "assignment") return "allowed"
  if (sessionId !== undefined && !access.sessions.some(({ id }) => id === sessionId)) return "forbidden"
  if (issueKey !== undefined && !access.issues.some(({ key }) => key === issueKey)) return "forbidden"
  return "allowed"
}
