import { DateTime, Effect } from "effect"
import { capture, Deployment } from "@easter-review-desk/deployment-settings/deployment-settings"

// The dated image tag: the UTC date, the short commit and a mark for uncommitted changes.
export const imageTag = Effect.gen(function* () {
  const { repositoryRoot } = yield* Deployment
  const now = yield* DateTime.now
  const date = DateTime.formatIso(now).slice(0, 10).replaceAll("-", "")
  const commit = (yield* capture("git", ["rev-parse", "--short=7", "HEAD"], repositoryRoot)).trim()
  const changes = (yield* capture("git", ["status", "--porcelain"], repositoryRoot)).trim()
  return `${date}-${commit}${changes === "" ? "" : "-dirty"}`
})
