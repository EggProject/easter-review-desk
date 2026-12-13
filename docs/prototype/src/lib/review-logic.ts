import type {
  BatchReview,
  Decision,
  DeskState,
  Outcome,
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
const outcomes: Record<Outcome, string> = {
  accepted: "Elfogadva",
  "accepted-with-changes": "Elfogadva változtatással",
  rejected: "Elutasítva",
}

export function kindLabel(kind: ReviewKind): string {
  return kinds[kind]
}

export function statusLabel(status: ReviewStatus): string {
  return statuses[status]
}

export function outcomeLabel(outcome: Outcome): string {
  return outcomes[outcome]
}

export function decisionProblem(
  review: Review,
  {
    outcome,
    optionId,
    note,
  }: { outcome: Outcome; optionId?: string; note: string }
): "kind" | "option" | "note" | undefined {
  if (review.kind === "batch") return "kind"
  if (
    optionId !== undefined &&
    !review.options.some((option) => option.id === optionId)
  )
    return "option"
  if (
    optionId === undefined &&
    review.options.length > 0 &&
    outcome !== "rejected"
  )
    return "option"
  if (outcome !== "accepted" && !note.trim()) return "note"
  return undefined
}

export function waitingLabel(fromIso: string, nowIso: string): string {
  const minutes = Math.floor((Date.parse(nowIso) - Date.parse(fromIso)) / 60000)
  if (minutes < 1) return "most"
  if (minutes < 60) return `${minutes} perce`
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60)
    const remaining = minutes % 60
    if (remaining === 0) return `${hours} órája`
    return `${hours} óra ${remaining} perce`
  }
  return `${Math.floor(minutes / 1440)} napja`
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
  reviews: Review[],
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
  reviews: Review[],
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
      return { key, label: issue ? `${issue.key} ${issue.title}` : key }
    }
    case "session": {
      const key = review.sessionId
      const session = state.sessions.find((session) => session.id === key)
      return { key, label: session?.name ?? key }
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

export function neighbourWaitingIds(
  state: DeskState,
  reviewId: string
): { prev?: string; next?: string; index: number; total: number } {
  const reviews = sortReviews(waitingReviews(state), "oldest")
  const index = reviews.findIndex((review) => review.id === reviewId)
  const prev = reviews[index - 1]
  const next = reviews[index + 1]
  return {
    index,
    total: reviews.length,
    ...(prev ? { prev: prev.id } : {}),
    ...(next ? { next: next.id } : {}),
  }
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

export function batchProgress(review: BatchReview): {
  total: number
  ok: number
  change: number
  open: number
} {
  const total = review.frames.length
  const ok = review.frames.filter((frame) => frame.verdict === "ok").length
  const change = review.frames.filter(
    (frame) => frame.verdict === "change"
  ).length
  return { total, ok, change, open: total - ok - change }
}

export function filterDecisions(
  decisions: Decision[],
  filter: { query?: string; issueKey?: string; outcome?: Outcome }
): Decision[] {
  const query = normalizeText(filter.query ?? "")
  return decisions.filter((decision) => {
    if (query) {
      const fields = [
        decision.id,
        decision.reviewTitle,
        decision.optionLabel,
        decision.note,
      ]
      if (!matchesQuery(query, fields)) return false
    }
    if (filter.issueKey && decision.issueKey !== filter.issueKey) return false
    if (filter.outcome && decision.outcome !== filter.outcome) return false
    return true
  })
}

export function searchAll(
  state: DeskState,
  query: string
): { reviews: Review[]; decisions: Decision[] } {
  if (!normalizeText(query)) return { reviews: [], decisions: [] }

  return {
    reviews: filterReviews(state.reviews, { query }),
    decisions: filterDecisions(state.decisions, { query }),
  }
}

type DiffPart = { type: "same" | "removed" | "added"; text: string }

function splitWords(text: string): string[] {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/) : []
}

function commonSubsequenceLengths(
  before: string[],
  after: string[]
): number[][] {
  const lengths = Array.from({ length: before.length + 1 }, () =>
    Array<number>(after.length + 1).fill(0)
  )
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      lengths[i][j] =
        before[i] === after[j]
          ? 1 + lengths[i + 1][j + 1]
          : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
  }
  return lengths
}

function walkDiff(
  before: string[],
  after: string[],
  lengths: number[][]
): DiffPart[] {
  const parts: DiffPart[] = []
  let i = 0
  let j = 0
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      parts.push({ type: "same", text: before[i] })
      i += 1
      j += 1
      continue
    }

    const removed: string[] = []
    const added: string[] = []
    while (i < before.length || j < after.length) {
      if (i < before.length && j < after.length && before[i] === after[j]) break

      if (
        j === after.length ||
        (i < before.length && lengths[i + 1][j] >= lengths[i][j + 1])
      ) {
        removed.push(before[i])
        i += 1
      } else {
        added.push(after[j])
        j += 1
      }
    }
    if (removed.length) parts.push({ type: "removed", text: removed.join(" ") })
    if (added.length) parts.push({ type: "added", text: added.join(" ") })
  }
  return parts
}

function mergeDiffParts(parts: DiffPart[]): DiffPart[] {
  const merged: DiffPart[] = []
  for (const part of parts) {
    const previous = merged.at(-1)
    if (previous?.type === part.type) {
      previous.text += ` ${part.text}`
    } else {
      merged.push({ ...part })
    }
  }
  return merged
}

export function wordDiff(before: string, after: string): DiffPart[] {
  const beforeWords = splitWords(before)
  const afterWords = splitWords(after)
  const lengths = commonSubsequenceLengths(beforeWords, afterWords)
  return mergeDiffParts(walkDiff(beforeWords, afterWords, lengths))
}
