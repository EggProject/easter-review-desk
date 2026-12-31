import type { HtmlPane, Side } from "@easter-review-desk/domain-schemas/media"
import type { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import type { Review } from "@easter-review-desk/review-state/lib/types"

type Detail = typeof DecisionDetail.Type
type Round = Detail["round"]
type Base = Omit<Review, "kind">

function pairSides(sides: readonly Side[] | undefined): readonly [Side, Side] | undefined {
  if (sides === undefined || sides.length !== 2) return undefined
  const [first, second] = sides
  return first !== undefined && second !== undefined ? [first, second] : undefined
}

function singleSide(sides: readonly Side[] | undefined): readonly [Side] | undefined {
  if (sides === undefined || sides.length !== 1) return undefined
  const [first] = sides
  return first !== undefined ? [first] : undefined
}

function content(base: Base, round: Round): Review | undefined {
  switch (round.kind) {
    case "before-after":
    case "spec-vs-result":
    case "reference-vs-ours": {
      const sides = pairSides(round.sides)
      return sides === undefined ? undefined : { ...base, kind: round.kind, sides }
    }
    case "single": {
      const sides = singleSide(round.sides)
      return sides === undefined ? undefined : { ...base, kind: "single", sides }
    }
    case "variants":
      return {
        ...base,
        kind: "variants",
        ...(round.current === undefined ? {} : { current: round.current }),
      }
    case "text":
      return round.before === undefined || round.after === undefined
        ? undefined
        : { ...base, kind: "text", before: round.before, after: round.after }
    case "video":
      return round.src === undefined ? undefined : { ...base, kind: "video", src: round.src }
    case "batch": {
      const [first, ...rest] = round.frames ?? []
      return first === undefined ? undefined : { ...base, kind: "batch", frames: [first, ...rest] }
    }
    case "html": {
      const panes = round.panes ?? []
      const [first, second] = panes
      if (first === undefined) return undefined
      if (panes.length === 1) return { ...base, kind: "html", panes: [first] as const }
      return panes.length === 2 && second !== undefined
        ? { ...base, kind: "html", panes: [first, second] satisfies readonly [HtmlPane, HtmlPane] }
        : undefined
    }
  }
}

export function archivedReview(review: Review, detail: Detail): Review | undefined {
  const { decision, round } = detail
  if (decision.reviewId !== review.id) return undefined
  const position = review.rounds.findIndex((item) => item.n === round.n)
  const submitted = review.rounds[position]
  if (submitted === undefined) return undefined
  const base = {
    id: review.id,
    title: decision.reviewTitle,
    question: round.question,
    issueKey: decision.issueKey,
    sessionId: decision.sessionId,
    page: review.page,
    tags: review.tags,
    createdAt: submitted.at,
    rounds: review.rounds.slice(0, position + 1),
    options: round.options,
    markers: round.markers,
    comments: review.comments,
    status: "decided" as const,
    decisionId: decision.id,
  }
  return content(base, round)
}
