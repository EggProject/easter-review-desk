import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { RequestAccess, ReviewWrites } from "@easter-review-desk/hyper-transport/services"
import { tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { expect } from "@effect/vitest"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"

const database = SqlClient.SqlClient.key
const publish = [database, LiveEvents.key]
const review = [...publish, ReviewWrites.key]
const effects = {
  "events.reportArrival": [[Arrival.key], "notification result"],
  "reviews.upload": [[...review, MediaFinalizer.key, Arrival.key], "identity, round, intake, marks, media, notification"],
  "reviews.saveAnnotation": [review, "agent marks and comment"],
  "reviews.comment": [review, "numbered comment"],
  "reviews.decide": [review, "decision, review status and following tasks"],
  "reviews.finishBatch": [review, "batch decision and following tasks"],
  "reviews.setFrameResult": [review, "frame result"],
  "reviews.saveMark": [review, "numbered mark"],
  "reviews.deleteMark": [review, "deleted mark"],
  "reviews.editMark": [review, "updated mark"],
  "reviews.withdraw": [review, "withdrawn review and following tasks"],
  "sessions.announce": [[database], "session identity"],
  "submissions.submit": [[...publish, MediaFinalizer.key], "submission and media"],
  "submissions.assign": [publish, "submission issue and session"],
  "tasks.follow": [[database], "working task"],
  "tasks.cancel": [[database], "cancelled task"],
} as const

const commands = {
  session_open: "sessions.announce",
  review_send: "reviews.upload",
  review_annotate: "reviews.saveAnnotation",
  review_withdraw: "reviews.withdraw",
  review_follow: "tasks.follow",
  "tasks/cancel": "tasks.cancel",
  submission_assign: "submissions.assign",
} as const satisfies Record<string, keyof typeof effects>

// These requests terminate inside the access gate, before the document routes.
const accessEffects = {
  "PATCH /api/preferences": [RequestAccess.key, LiveEvents.key, "Better Auth user preferences and invalidation"],
  "POST /api/html-ticket": [RequestAccess.key, "htmlSession", "pending single-use ticket"],
  "POST /html/.session": [RequestAccess.key, "htmlSession", "consumed ticket and cookie"],
  "POST /api/auth/sign-in/email": [RequestAccess.key, "Better Auth", "new session"],
  "POST /api/auth/sign-out": [RequestAccess.key, "Better Auth", "revoked session"],
  "POST /api/auth/api-key/create": [RequestAccess.key, "Better Auth", "extension key"],
  "POST /api/auth/api-key/delete": [RequestAccess.key, "Better Auth", "revoked extension key"],
  "GET /api/auth/oauth2/authorize": [RequestAccess.key, "Better Auth", "authorization code"],
  "POST /api/auth/oauth2/consent": [RequestAccess.key, "Better Auth", "consent"],
  "POST /api/auth/oauth2/token": [RequestAccess.key, "Better Auth", "tokens"],
  "POST /api/auth/oauth2/revoke": [RequestAccess.key, "Better Auth", "revoked tokens"],
  "review_send.file": [RequestAccess.key, "transfers", "pending upload"],
  "/mcp/file": [RequestAccess.key, "transfers", "one-use file transfer"],
} as const

export function verifyOperationEffects() {
  const expected: string[] = []
  HttpApi.reflect(ReviewDeskApi, {
    onGroup() {},
    onEndpoint({ group, endpoint }) {
      if (endpoint.method !== "GET") expected.push(group.identifier + "." + endpoint.identifier)
    },
  })
  expect(Object.keys(effects).sort()).toEqual(expected.sort())
  const reads = ["decisions_search", "review_get", "submissions_list"]
  expect(Object.keys(commands).sort()).toEqual([
    ...Object.keys(tools).filter((name) => !reads.includes(name)), "session_open", "tasks/cancel",
  ].sort())
  for (const [command, operation] of Object.entries(commands)) {
    const [services, state] = effects[operation]
    expect(services, command).toContain(database)
    if (operation.startsWith("reviews.")) expect(services, command).toContain(ReviewWrites.key)
    expect(state, command).toBeTruthy()
  }
  for (const [path, services] of Object.entries(accessEffects)) {
    expect(services, path).toContain(RequestAccess.key)
  }
}
