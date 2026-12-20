import { config } from "../config"
import type {
  DeskState,
  Review,
  ReviewKind,
  ReviewStatus,
  Shot,
} from "./types"

const kinds: Record<ReviewKind, string> = {
  "before-after": "Előtte és utána",
  "spec-vs-result": "Terv és megvalósítás",
  "reference-vs-ours": "Referencia és a miénk",
  single: "Egy kép",
  variants: "Változatok",
  text: "Szöveg",
  video: "Videó",
  batch: "Sorozat",
  html: "HTML",
}
const statuses: Record<ReviewStatus, string> = {
  "waiting-user": "Rád vár",
  "waiting-agent": "Az agentre vár",
  decided: "Eldöntve",
  superseded: "Felülírva",
}
export function kindLabel(kind: ReviewKind): string {
  return kinds[kind]
}

export function statusLabel(status: ReviewStatus): string {
  return statuses[status]
}

export function waitingLabel(fromIso: string, nowIso: string): string {
  const { msPerMinute, showMinutesFrom, minutesPerHour, minutesPerDay } = config.time
  const minutes = Math.floor((Date.parse(nowIso) - Date.parse(fromIso)) / msPerMinute)
  if (minutes < showMinutesFrom) return "most"
  if (minutes < minutesPerHour) return `${String(minutes)} perce`
  if (minutes < minutesPerDay) {
    const hours = Math.floor(minutes / minutesPerHour)
    const remaining = minutes % minutesPerHour
    if (remaining === 0) return `${String(hours)} órája`
    return `${String(hours)} óra ${String(remaining)} perce`
  }
  return `${String(Math.floor(minutes / minutesPerDay))} napja`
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
  state: DeskState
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
      return { key: review.kind, label: kindLabel(review.kind) }
    case "none":
      return { key: "all", label: "" }
  }
}

export function groupReviews(
  reviews: Review[],
  by: GroupBy,
  state: DeskState
): ReviewGroup[] {
  const groups = new Map<string, ReviewGroup>()
  for (const review of reviews) {
    const { key, label } = reviewGroup(review, by, state)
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
  }
): ReviewGroup[] {
  const rows = filterReviews(state.reviews, {
    ...filter,
    statuses: filter.scope === "all" ? undefined : [filter.scope],
  })
  return groupReviews(sortReviews(rows, filter.order), filter.groupBy, state)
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
