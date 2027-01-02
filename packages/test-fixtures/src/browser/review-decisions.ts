import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import type { Review } from "@easter-review-desk/domain-schemas/review"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import type { i18n } from "@easter-review-desk/translations/translations"
import { Schema } from "effect"

/**
 * The fixed instant of the comparison sample. Every timestamp equals the
 * desk clock, so both clients show the "now" waiting label.
 */
export const reviewExampleNow = "2026-01-01T00:00:00.000Z"

export const reviewExampleIssueKey = "SHOP-101"
export const reviewExampleIssueTitle = "Card layout"

export const reviewExampleImage = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">' +
    '<rect width="640" height="360" fill="#eef1f5"/>' +
    '<rect x="96" y="48" width="448" height="264" rx="18" fill="#ffffff" stroke="#c7ced8" stroke-width="2"/>' +
    '<rect x="128" y="80" width="176" height="18" rx="9" fill="#334155"/>' +
    '<rect x="128" y="112" width="248" height="12" rx="6" fill="#94a3b8"/>' +
    '<rect x="128" y="134" width="208" height="12" rx="6" fill="#cbd5e1"/>' +
    '<rect x="128" y="172" width="384" height="84" rx="12" fill="#dbeafe"/>' +
    '<rect x="148" y="196" width="144" height="14" rx="7" fill="#60a5fa"/>' +
    '<rect x="148" y="220" width="208" height="10" rx="5" fill="#93c5fd"/>' +
    '<rect x="128" y="280" width="96" height="16" rx="8" fill="#475569"/>' +
  "</svg>"
)

export const reviewExampleViewerClass = "review-example-viewer"
export const reviewExampleViewerImageClass = "review-example-viewer-image"

const reviewExampleShot: Shot = {
  id: "shot-1",
  src: reviewExampleImage,
  width: 800,
  measuredWidth: 800,
  height: 600,
  capturedAt: reviewExampleNow,
  commit: "abc1234"
}

/**
 * The small, neutral review of the comparison page: one single-picture
 * waiting review with two options, two comments, two rounds and an issue
 * title for the facts tab.
 */
export const reviewExampleReview: Review = {
  id: "review-1",
  kind: "single",
  title: "Check the picture",
  question: "Is the layout right?",
  issueKey: reviewExampleIssueKey,
  sessionId: "session-134",
  page: "Checkout",
  tags: ["mobile", "cart"],
  status: "waiting-user",
  createdAt: reviewExampleNow,
  rounds: [
    {
      n: 1,
      at: reviewExampleNow,
      summary: "First pass",
      outcome: "accepted-with-changes",
      note: "Tighten spacing"
    },
    {
      n: 2,
      at: reviewExampleNow,
      summary: "Second pass",
      outcome: "accepted",
      note: ""
    }
  ],
  options: [
    {
      id: "compact",
      label: "Compact layout",
      description: "Shows the short card",
      recommended: true
    },
    {
      id: "full",
      label: "Full layout",
      description: "Shows every field",
      recommended: false
    }
  ],
  markers: [],
  comments: [
    {
      id: "comment-1",
      author: "agent",
      text: "Check the heading",
      at: reviewExampleNow
    },
    {
      id: "comment-2",
      author: "user",
      text: "Updated copy",
      at: reviewExampleNow
    }
  ],
  sides: [
    {
      id: "a",
      label: "Result",
      shots: [reviewExampleShot]
    }
  ]
}

/**
 * The initial desk snapshot of the React reference. It holds the sample
 * review and its issue, without decisions, submissions or sessions.
 */
export const reviewExampleSnapshot = {
  reviews: [reviewExampleReview],
  decisions: [],
  submissions: [],
  sessions: [],
  issues: [{ key: reviewExampleIssueKey, title: reviewExampleIssueTitle }]
}

export const reviewExampleQueue: ReadonlyArray<Review> = [
  { ...reviewExampleReview, createdAt: "2025-12-31T23:59:59.000Z" },
  { ...reviewExampleReview, id: "review-2", title: reviewExampleIssueTitle }
]

const reviewAuthorLabelsSchema = Schema.Struct({
  agent: Schema.NonEmptyString,
  user: Schema.NonEmptyString,
  initials: Schema.NonEmptyString
})

const reviewOutcomeLabelsSchema = Schema.Struct({
  accepted: Schema.NonEmptyString,
  "accepted-with-changes": Schema.NonEmptyString,
  rejected: Schema.NonEmptyString
})

const reviewDecisionLabelsSchema = Schema.Struct({
  options: Schema.NonEmptyString,
  recommended: Schema.NonEmptyString,
  comment: Schema.NonEmptyString,
  accept: Schema.NonEmptyString,
  change: Schema.NonEmptyString,
  reject: Schema.NonEmptyString,
  optionHint: Schema.NonEmptyString,
  noteHint: Schema.NonEmptyString,
  outcomes: reviewOutcomeLabelsSchema
})

const reviewCommentsLabelsSchema = Schema.Struct({
  addComment: Schema.NonEmptyString,
  commentScope: Schema.NonEmptyString,
  commentHint: Schema.NonEmptyString,
  send: Schema.NonEmptyString,
  author: reviewAuthorLabelsSchema
})

const reviewRoundsLabelsSchema = Schema.Struct({
  decided: Schema.NonEmptyString,
  author: reviewAuthorLabelsSchema
})

const reviewFactsLabelsSchema = Schema.Struct({
  issue: Schema.NonEmptyString,
  session: Schema.NonEmptyString,
  page: Schema.NonEmptyString,
  tags: Schema.NonEmptyString,
  received: Schema.NonEmptyString
})

const reviewFrameLabelsSchema = Schema.Struct({
  back: Schema.NonEmptyString,
  full: Schema.NonEmptyString,
  fullHint: Schema.NonEmptyString,
  exit: Schema.NonEmptyString,
  escape: Schema.NonEmptyString,
  queue: Schema.NonEmptyString,
  previous: Schema.NonEmptyString,
  next: Schema.NonEmptyString,
  resize: Schema.NonEmptyString,
  resizeMarks: Schema.NonEmptyString
})

const reviewSidePanelLabelsSchema = Schema.Struct({
  tabs: Schema.Struct({
    decision: Schema.NonEmptyString,
    facts: Schema.NonEmptyString
  }),
  decision: reviewDecisionLabelsSchema,
  comments: reviewCommentsLabelsSchema,
  rounds: reviewRoundsLabelsSchema,
  facts: reviewFactsLabelsSchema
})

const reviewStatusLabelsSchema = Schema.Struct({
  "waiting-user": Schema.NonEmptyString,
  "waiting-agent": Schema.NonEmptyString,
  decided: Schema.NonEmptyString,
  superseded: Schema.NonEmptyString
})

const reviewTemplatesSchema = Schema.Struct({
  position: Schema.NonEmptyString,
  comments: Schema.NonEmptyString,
  rounds: Schema.NonEmptyString,
  round: Schema.NonEmptyString
})

/**
 * Every localized text the comparison fixture hands to the Effect UI
 * controls. The frame's `kind` and `status` and the side panel's
 * `statusLabel` are selected from `statuses` while rendering.
 */
export const ReviewExampleLabels = Schema.Struct({
  language: Language,
  leave: Schema.Struct({
    title: Schema.NonEmptyString,
    description: Schema.NonEmptyString,
    stay: Schema.NonEmptyString,
    discard: Schema.NonEmptyString
  }),
  frame: reviewFrameLabelsSchema,
  sidePanel: reviewSidePanelLabelsSchema,
  statuses: reviewStatusLabelsSchema,
  kindSingle: Schema.NonEmptyString,
  now: Schema.NonEmptyString,
  noOption: Schema.NonEmptyString,
  positionOne: Schema.NonEmptyString,
  waitingZero: Schema.NonEmptyString,
  sentNow: Schema.NonEmptyString,
  templates: reviewTemplatesSchema
})
export type ReviewExampleLabels = typeof ReviewExampleLabels.Type

type ReviewTemplateKey = "review.position" | "review.comments" | "review.rounds" | "review.round"

function translationTemplate(
  translations: i18n,
  language: Language,
  key: ReviewTemplateKey
): string {
  const value: unknown = translations.getResource(language, "web", key)
  if (typeof value !== "string") {
    throw new Error("Missing translation template: " + key)
  }
  return value
}

/** Preserve the three text runs of the translated tab, including its localized count. */
export function formatReviewTab(template: string, total: number, language: Language) {
  const [before, count, after, extra] = template.split(/<\/?part>/u)
  if (before === undefined || !count || after === undefined || extra !== undefined) {
    throw new Error("Missing or repeated count in the review tab")
  }
  return [before, formatReviewTemplate(count, { total }, language), after] as const
}

function stripPartTags(text: string): string {
  return text.replace(/<\/?part>/g, "")
}

/**
 * Builds a localized text from a catalogue template without its `<part>`
 * markup. `values` maps the placeholder names of numeric interpolations such
 * as `{{total, number}}` to their numbers.
 */
export function formatReviewTemplate(
  template: string,
  values: Readonly<Record<string, number>>,
  language: Language
): string {
  const formatter = new Intl.NumberFormat(language)
  return stripPartTags(template).replace(
    /\{\{\s*([\w-]+)\s*,\s*number\s*\}\}/g,
    (match: string, name: string) => {
      const value = values[name]
      return value === undefined ? match : formatter.format(value)
    }
  )
}

/**
 * Builds the comparison fixture's labels from the original web catalogue
 * keys, in the requested language, without any catalogue markup.
 */
export async function reviewExampleLabels(
  language: Language
): Promise<ReviewExampleLabels> {
  const translations = await createTranslations(language)
  const translate = translations.getFixedT(language, "web")
  const author = {
    agent: translate("author.agent"),
    user: translate("author.user"),
    initials: translate("author.initials")
  }
  const statuses = {
    "waiting-user": translate("navigation.status.user"),
    "waiting-agent": translate("navigation.status.agent"),
    decided: translate("navigation.status.decided"),
    superseded: translate("navigation.status.superseded")
  }
  const now = translate("navigation.time.now")
  return {
    language,
    leave: {
      title: translate("leave.title"),
      description: translate("leave.description"),
      stay: translate("leave.stay"),
      discard: translate("leave.discard")
    },
    frame: {
      back: translate("review.back"),
      full: translate("review.full"),
      fullHint: translate("review.fullHint"),
      exit: translate("review.exit"),
      escape: translate("key.escape"),
      queue: translate("review.queue"),
      previous: translate("review.previous"),
      next: translate("review.next"),
      resize: translate("review.resize"),
      resizeMarks: translate("review.resizeMarks")
    },
    sidePanel: {
      tabs: {
        decision: translate("review.decision"),
        facts: translate("review.facts")
      },
      decision: {
        options: translate("decision.options"),
        recommended: translate("decision.recommended"),
        comment: translate("decision.comment"),
        accept: translate("decision.accept"),
        change: translate("decision.change"),
        reject: translate("decision.reject"),
        optionHint: translate("decision.optionHint"),
        noteHint: translate("decision.noteHint"),
        outcomes: {
          accepted: translate("decision.accepted"),
          "accepted-with-changes": translate("decision.changed"),
          rejected: translate("decision.rejected")
        }
      },
      comments: {
        addComment: translate("review.addComment"),
        commentScope: translate("review.commentScope"),
        commentHint: translate("review.commentHint"),
        send: translate("review.send"),
        author
      },
      rounds: {
        decided: translate("review.decided"),
        author
      },
      facts: {
        issue: translate("navigation.issue"),
        session: translate("navigation.session"),
        page: translate("review.page"),
        tags: translate("review.tags"),
        received: translate("review.received")
      }
    },
    statuses,
    kindSingle: translate("navigation.kind.single"),
    now,
    noOption: translate("decision.noOption"),
    positionOne: stripPartTags(
      translate("review.position", { index: 1, total: 1 })
    ),
    waitingZero: stripPartTags(translate("review.waiting", { count: 0 })),
    sentNow: translate("review.sent", { time: now }),
    templates: {
      position: translationTemplate(translations, language, "review.position"),
      comments: translationTemplate(translations, language, "review.comments"),
      rounds: translationTemplate(translations, language, "review.rounds"),
      round: translationTemplate(translations, language, "review.round")
    }
  }
}
