import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Comment } from "@easter-review-desk/domain-schemas/review"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import {
  formatReviewTemplate,
  reviewExampleLabels,
  reviewExampleNow,
  reviewExampleReview
} from "@easter-review-desk/test-fixtures/browser/review-decisions"
import {
  SAMPLE_MARKERS,
  sampleMarkLabels,
  sampleRowLabels,
  type MarkSampleLabels
} from "@easter-review-desk/test-fixtures/browser/review-marks-samples"

/**
 * Expected results of the marks and review interaction checks.
 *
 * Marks screen (`useMarks`):
 * - Initially the list has two rows: agent mark 1 with note "Check contrast"
 *   and no edit or delete control, and user mark 2 with note "Spacing" and
 *   both edit and delete controls. The overlay shows both marks with the
 *   localized picture label and no selected mark.
 * - Selecting a mark by overlay click and by keyboard on the row button sets
 *   `aria-current="true"` on the matching overlay mark and row button only.
 * - The editor shows the note field focused with the caret at the end, the
 *   color "purple" and shape "ellipse" pressed, and enabled Save and Cancel
 *   buttons. The edit and delete actions are absent while it is open.
 * - Escape in the note field cancels without changing the mark. Changing the
 *   note to "Cancelled edit", the color to "yellow" and the shape to "rect",
 *   then pressing Cancel, also leaves the mark unchanged.
 * - Reopening the editor shows the original values. Selecting the color
 *   "green" and the shape "rect", with the note "Fixed gap", saves the mark:
 *   the row shows the new note, the overlay tooltip shows it, and reopening
 *   the editor shows green and rect selected. An empty or whitespace note
 *   disables Save.
 * - Deleting user mark 2 removes its row and overlay mark, leaving only the
 *   agent mark with its single row button. The marks list has one row.
 * - At the end, the draw toggle (initially not pressed) turns drawing on: the
 *   toggle is pressed and the sample draft appears at 12.5% left, 78% top with
 *   25% width and 15% height of the picture. Dragging the mouse from 55% to
 *   85% on both axes shows the preview on the same rectangle during the drag;
 *   on release the preview disappears and the draft covers 55% left, 55% top
 *   with 30% width and 30% height of the picture. The toggle stays pressed
 *   and the marks list still has its single row.
 *
 * Review screen (`useReview`):
 * - The header shows the review title, single kind, issue key, session id,
 *   status "waiting-user" and the single queue position "1 / 1" with both
 *   queue buttons disabled. The decision tab is selected; the question, option
 *   group, unchecked options with their descriptions, empty note field and
 *   three disabled decision buttons are visible. The hint shows the option and
 *   note hints together.
 * - Picking "Compact layout" enables only Accept and leaves the note hint.
 *   Before the note is typed, full screen opens from the header: the
 *   maximized title, the viewer picture and the exit button with its Escape
 *   hint are visible, the decision panel is hidden and focus stays on the
 *   full-screen button or moves to the exit button. Escape leaves full screen
 *   and returns focus to the full-screen button. Entering again and pressing
 *   the exit button also leaves full screen. After either exit the Decision
 *   tab is selected, "Compact layout" stays checked, the note stays empty,
 *   Accept stays enabled and Change and Reject stay disabled.
 * - Typing "Looks good" enables Change and Reject and removes both hints.
 * - ArrowRight moves focus from the Decision tab to the Comments tab without
 *   selecting it; Enter selects the Comments tab. The comments tab is labeled
 *   with two comments, both listed oldest first with their author and "now";
 *   the comment field is empty, the Send button is disabled and the comment
 *   scope button is enabled.
 * - Typing "Ready to ship" enables Send. The rounds tab (clicked) lists two
 *   rounds newest first: Round 2 "Second pass" accepted without a note, then
 *   Round 1 "First pass" accepted with changes and the note "Tighten spacing".
 *   The details tab shows Issue "SHOP-101 · Card layout", Session
 *   "session-134", Page "Checkout", Tags "mobile" and "cart", and Received
 *   "now".
 * - Home from the focused details tab focuses Decision without selecting it;
 *   Enter selects Decision. The Compact layout option and the note "Looks
 *   good" are still set. Comments still holds the "Ready to ship" draft.
 * - Pressing Send with Space submits the comment: the comments tab label and
 *   panel change to three comments, the new comment appears last with author
 *   "user" and "now", the field is empty and Send is disabled.
 * - Accepting sends the accepted decision with option "compact" and note
 *   "Looks good". The decision panel becomes an alert titled with the accepted
 *   outcome, showing "Compact layout", "Looks good" and "now", and the options,
 *   note field and decision buttons are gone. The header status becomes
 *   "decided", the queue shows "0 waiting" with Next disabled and no Previous
 *   button, and Round 2 now shows the note "Looks good".
 *
 * Network contract of the React reference, mocked by the caller at these
 * URLs:
 * - `reviewMarksRequests.decision` posts the accepted decision; the response is
 *   `reviewMarksResponses.decision` (same shape as `Decision`).
 * - `reviewMarksRequests.comment` posts the user comment; the response is
 *   `reviewMarksResponses.comment` (same shape as `Comment`).
 */
export const reviewMarksSample = {
  marks: {
    agent: { n: 1, author: "agent", note: "Check contrast" },
    user: {
      n: 2,
      author: "user",
      note: "Spacing",
      color: "purple",
      shape: "ellipse"
    }
  },
  drawing: {
    from: { x: 0.55, y: 0.55 },
    to: { x: 0.85, y: 0.85 },
    initial: { x: 0.125, y: 0.78, w: 0.25, h: 0.15 },
    tolerancePx: 1
  },
  cancelledEdit: { note: "Cancelled edit", color: "yellow", shape: "rect" },
  savedEdit: { note: "Fixed gap", color: "green", shape: "rect" },
  review: {
    id: "review-1",
    title: "Check the picture",
    question: "Is the layout right?",
    issueKey: "SHOP-101",
    issueTitle: "Card layout",
    sessionId: "session-134",
    page: "Checkout",
    tags: ["mobile", "cart"],
    option: {
      id: "compact",
      label: "Compact layout",
      description: "Shows the short card"
    },
    otherOption: {
      id: "full",
      label: "Full layout",
      description: "Shows every field"
    },
    decision: {
      outcome: "accepted",
      optionId: "compact",
      note: "Looks good"
    },
    comment: { author: "user", text: "Ready to ship" },
    comments: [
      { author: "agent", text: "Check the heading" },
      { author: "user", text: "Updated copy" }
    ],
    rounds: [
      {
        n: 2,
        summary: "Second pass",
        outcome: "accepted",
        note: ""
      },
      {
        n: 1,
        summary: "First pass",
        outcome: "accepted-with-changes",
        note: "Tighten spacing"
      }
    ],
    decisionId: "review-example-decision",
    commentId: "review-example-comment-3"
  }
} as const

const decisionOption = reviewExampleReview.options.find(
  (option) => option.id === reviewMarksSample.review.decision.optionId
)
if (decisionOption === undefined) {
  throw new Error("Missing review example option")
}

export const reviewMarksRequests = {
  decision: {
    url: `/api/reviews/${reviewExampleReview.id}/decisions`,
    method: "POST",
    body: {
      outcome: reviewMarksSample.review.decision.outcome,
      optionId: reviewMarksSample.review.decision.optionId,
      note: reviewMarksSample.review.decision.note
    }
  },
  comment: {
    url: `/api/reviews/${reviewExampleReview.id}/comments`,
    method: "POST",
    body: reviewMarksSample.review.comment
  }
} as const

export const reviewMarksResponses = {
  decision: {
    id: reviewMarksSample.review.decisionId,
    reviewId: reviewExampleReview.id,
    reviewTitle: reviewExampleReview.title,
    issueKey: reviewExampleReview.issueKey,
    sessionId: reviewExampleReview.sessionId,
    outcome: reviewMarksSample.review.decision.outcome,
    optionId: decisionOption.id,
    optionLabel: decisionOption.label,
    note: reviewMarksSample.review.decision.note,
    at: reviewExampleNow
  } satisfies Decision,
  comment: {
    id: reviewMarksSample.review.commentId,
    author: reviewMarksSample.review.comment.author,
    text: reviewMarksSample.review.comment.text,
    at: reviewExampleNow
  } satisfies Comment
}

function sampleRowLabel(labels: MarkSampleLabels, n: number) {
  const marker = SAMPLE_MARKERS.find((entry) => entry.n === n)
  if (marker === undefined) {
    throw new Error("Missing sample mark: " + String(n))
  }
  return sampleRowLabels(labels, marker)
}

function sampleMarkName(labels: MarkSampleLabels, n: number) {
  const marker = SAMPLE_MARKERS.find((entry) => entry.n === n)
  const named = marker === undefined
    ? undefined
    : labels.names.find((entry) => entry.id === marker.id)
  if (named === undefined) {
    throw new Error("Missing sample mark name: " + String(n))
  }
  return named.name
}

/**
 * Localized labels and tiered helpers for the marks and review screens. Every
 * visible and accessible text the interaction helpers look for comes from the
 * active translation catalogue; the fixed sample content above stays
 * independent of the language.
 */
export async function reviewMarksFixture(language: Language) {
  const translations = await createTranslations(language)
  const translate = translations.getFixedT(language, "web")
  const marks = sampleMarkLabels(translate)
  const review = await reviewExampleLabels(language)
  return {
    language,
    marks: {
      title: marks.list.title,
      save: marks.list.save,
      cancel: marks.list.cancel,
      draw: marks.draw,
      pixels: marks.pixels,
      colorGroup: marks.list.color,
      colorNames: marks.list.colorNames,
      shapeGroup: marks.list.shape,
      shapeNames: marks.list.shapeNames,
      author: { agent: marks.list.agent, user: marks.list.user },
      editLabel: (n: number) => sampleRowLabel(marks, n).edit,
      deleteLabel: (n: number) => sampleRowLabel(marks, n).delete,
      noteLabel: (n: number) => sampleRowLabel(marks, n).note,
      target: (n: number) => sampleMarkName(marks, n)
    },
    review: {
      labels: review,
      tabs: {
        decision: review.sidePanel.tabs.decision,
        facts: review.sidePanel.tabs.facts,
        comments: (total: number) =>
          formatReviewTemplate(review.templates.comments, { total }, language),
        rounds: (total: number) =>
          formatReviewTemplate(review.templates.rounds, { total }, language)
      },
      roundTitle: (n: number) =>
        formatReviewTemplate(review.templates.round, { n }, language)
    }
  }
}

export type ReviewMarksFixture = Awaited<ReturnType<typeof reviewMarksFixture>>
