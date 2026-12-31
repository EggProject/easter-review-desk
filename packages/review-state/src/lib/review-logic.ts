import type { TFunction } from "@easter-review-desk/translations/translations"
import { config } from "../config.ts"
import type {
  DeskState,
  Review,
  ReviewKind,
  ReviewStatus,
  Shot,
} from "./types.ts"

type Translate = TFunction<"web">

const kinds: Record<ReviewKind, (t: Translate) => string> = {
  "before-after": t => t("navigation.kind.beforeAfter", { ns: "web" }),
  "spec-vs-result": t => t("navigation.kind.specResult", { ns: "web" }),
  "reference-vs-ours": t => t("navigation.kind.reference", { ns: "web" }),
  single: t => t("navigation.kind.single", { ns: "web" }),
  variants: t => t("navigation.kind.variants", { ns: "web" }),
  text: t => t("navigation.kind.text", { ns: "web" }),
  video: t => t("navigation.kind.video", { ns: "web" }),
  batch: t => t("navigation.kind.batch", { ns: "web" }),
  html: t => t("navigation.kind.html", { ns: "web" }),
}

const statuses: Record<ReviewStatus, (t: Translate) => string> = {
  "waiting-user": t => t("navigation.status.user", { ns: "web" }),
  "waiting-agent": t => t("navigation.status.agent", { ns: "web" }),
  decided: t => t("navigation.status.decided", { ns: "web" }),
  superseded: t => t("navigation.status.superseded", { ns: "web" }),
}

export function kindLabel(kind: ReviewKind, t: Translate): string {
  return kinds[kind](t)
}

export function statusLabel(status: ReviewStatus, t: Translate): string {
  return statuses[status](t)
}

export function waitingLabel(fromIso: string, nowIso: string, t: Translate): string {
  const { msPerMinute, showMinutesFrom, minutesPerHour, minutesPerDay } = config.time
  const minutes = Math.floor((Date.parse(nowIso) - Date.parse(fromIso)) / msPerMinute)
  if (minutes < showMinutesFrom) return t("navigation.time.now", { ns: "web" })
  if (minutes < minutesPerHour) return t("navigation.time.minutes", { ns: "web", count: minutes })
  if (minutes < minutesPerDay) {
    const hours = Math.floor(minutes / minutesPerHour)
    const remaining = minutes % minutesPerHour
    if (remaining === 0) return t("navigation.time.hours", { ns: "web", count: hours })
    return t("navigation.time.combined", { ns: "web", hours, count: remaining })
  }
  return t("navigation.time.days", { ns: "web", count: Math.floor(minutes / minutesPerDay) })
}

export function normalizeText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
}

function matchesQuery(query: string, values: string[]): boolean {
  return values.some((value) => normalizeText(value).includes(query))
}

export function filterReviews(
  reviews: readonly Review[],
  filter: {
    query?: string
    kinds?: ReviewKind[]
    issueKey?: string
    sessionId?: string
    statuses?: ReviewStatus[]
  }
): Review[] {
  const query = normalizeText(filter.query ?? "")
  return reviews.filter((review) => {
    if (query) {
      const fields = [
        review.title,
        review.question,
        review.page,
        review.issueKey,
        ...review.tags,
      ]
      if (!matchesQuery(query, fields)) return false
    }
    if (filter.kinds?.length && !filter.kinds.includes(review.kind))
      return false
    if (filter.issueKey && review.issueKey !== filter.issueKey) return false
    if (filter.sessionId && review.sessionId !== filter.sessionId) return false
    if (filter.statuses?.length && !filter.statuses.includes(review.status)) {
      return false
    }
    return true
  })
}

export function sortReviews(
  reviews: readonly Review[],
  order: "oldest" | "newest"
): Review[] {
  const direction = order === "oldest" ? 1 : -1
  return [...reviews].sort((a, b) => {
    const difference = Date.parse(a.createdAt) - Date.parse(b.createdAt)
    return difference * direction
  })
}

type GroupBy = "issue" | "session" | "kind" | "none"
type ReviewGroup = { key: string; label: string; reviews: Review[] }

function reviewGroup(
  review: Review,
  by: GroupBy,
  state: DeskState,
  t: Translate
): Pick<ReviewGroup, "key" | "label"> {
  switch (by) {
    case "issue": {
      const key = review.issueKey
      const issue = state.issues.find((issue) => issue.key === key)
      return { key, label: issue?.title ? `${key} ${issue.title}` : key }
    }
    case "session": {
      const key = review.sessionId
      return { key, label: key }
    }
    case "kind":
      return { key: review.kind, label: kindLabel(review.kind, t) }
    case "none":
      return { key: "all" satisfies "all" | GroupBy, label: "" }
  }
}

export function groupReviews(
  reviews: Review[],
  by: GroupBy,
  state: DeskState,
  t: Translate
): ReviewGroup[] {
  const groups = new Map<string, ReviewGroup>()
  for (const review of reviews) {
    const { key, label } = reviewGroup(review, by, state, t)
    const group = groups.get(key)
    if (group) {
      group.reviews.push(review)
    } else {
      groups.set(key, { key, label, reviews: [review] })
    }
  }
  return [...groups.values()]
}

export function inboxGroups(
  state: DeskState,
  filter: Omit<Parameters<typeof filterReviews>[1], "statuses"> & {
    scope: "waiting-user" | "waiting-agent" | "all"
    order: Parameters<typeof sortReviews>[1]
    groupBy: GroupBy
  },
  t: Translate
): ReviewGroup[] {
  const rows = filterReviews(state.reviews, {
    ...filter,
    ...(filter.scope === "all" ? {} : { statuses: [filter.scope] }),
  })
  return groupReviews(sortReviews(rows, filter.order), filter.groupBy, state, t)
}

// A click on the chosen issue clears it only on the waiting list: from another screen the click
// asks for that issue's list.
export function issueAfterClick(
  current: string | undefined,
  clicked: string,
  onInbox: boolean
): string | undefined {
  return onInbox && current === clicked ? undefined : clicked
}

function waitingReviews(state: DeskState): Review[] {
  return state.reviews.filter((review) => review.status === "waiting-user")
}

export function waitingCount(state: DeskState): number {
  return waitingReviews(state).length
}

/**
 * The tooltip of a sidebar menu button. The registry sidebar only hides the tooltip of an
 * expanded sidebar: it still opens on focus and takes the first Escape, so it gets none.
 */
export function menuTooltip(
  sidebar: "expanded" | "collapsed",
  label: string
): string | undefined {
  return sidebar === "collapsed" ? label : undefined
}

export function widthMismatch(shot: Shot): boolean {
  return shot.width !== shot.measuredWidth
}
