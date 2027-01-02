import { Comment } from "@easter-review-desk/domain-schemas/review"
import { Schema } from "effect"

/**
 * One comment of the history as the comments list shows it: the comment's
 * identity and author, its text, its timestamp for ordering and the caller's
 * localized waiting text.
 */
export const ReviewCommentEntry = Schema.Struct({
  id: Schema.String,
  author: Comment.fields.author,
  text: Schema.String,
  at: Schema.String,
  waiting: Schema.NonEmptyString
})
export type ReviewCommentEntry = typeof ReviewCommentEntry.Type

/**
 * The decision of one round as the rounds list shows it: the localized
 * outcome label and the decision note lines.
 */
export const ReviewRoundDecision = Schema.Struct({
  label: Schema.NonEmptyString,
  notes: Schema.Array(Schema.String)
})
export type ReviewRoundDecision = typeof ReviewRoundDecision.Type

/**
 * One round of the history as the rounds list shows it: its number, its
 * localized title and sent line, the agent's summary and, when the reviewer
 * already decided in the round, the decision label and note lines. Entries
 * arrive in the order of `review.rounds`; the list shows the newest first.
 */
export const ReviewRoundEntry = Schema.Struct({
  n: Schema.Number,
  title: Schema.NonEmptyString,
  sent: Schema.NonEmptyString,
  summary: Schema.String,
  decision: Schema.optional(ReviewRoundDecision)
})
export type ReviewRoundEntry = typeof ReviewRoundEntry.Type

/**
 * The comment entries oldest first, sorted by their timestamps. Entries
 * with the same timestamp keep their input order. The input is not changed.
 */
export const commentEntriesInOrder = (
  comments: ReadonlyArray<ReviewCommentEntry>
): ReadonlyArray<ReviewCommentEntry> =>
  comments
    .slice()
    .sort((left, right) => Date.parse(left.at) - Date.parse(right.at))

/**
 * The round entries newest first, reversing the order of `review.rounds`.
 * The input is not changed.
 */
export const roundEntriesInOrder = (
  rounds: ReadonlyArray<ReviewRoundEntry>
): ReadonlyArray<ReviewRoundEntry> => rounds.slice().reverse()
