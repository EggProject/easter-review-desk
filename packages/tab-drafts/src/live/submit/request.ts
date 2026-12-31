import type { MarkColor } from "@easter-review-desk/domain-schemas/mark"
import type { SubmitRequest } from "@easter-review-desk/http-contract/submissions/requests"
import type { LiveMark } from "@easter-review-desk/page-capture/messages"

export interface SubmissionMark {
  readonly mark: LiveMark
  readonly dataUrl: string
  readonly width: number
  readonly height: number
  readonly color: MarkColor
  readonly note: string
}

export interface SubmissionDraft {
  readonly pageUrl: string
  readonly pageTitle: string
  readonly marks: readonly SubmissionMark[]
  readonly sessionId?: string
  readonly issueKey?: string
}

export function submissionRequest(draft: SubmissionDraft): typeof SubmitRequest.Type {
  return {
    pageUrl: draft.pageUrl,
    pageTitle: draft.pageTitle,
    marks: draft.marks.map(({ mark, dataUrl, width, height, note, color }) => ({
      picture: { src: dataUrl, width, height, x: mark.x, y: mark.y, w: mark.w, h: mark.h },
      note,
      color,
    })),
    ...(draft.sessionId ? { sessionId: draft.sessionId } : {}),
    ...(draft.issueKey ? { issueKey: draft.issueKey } : {}),
  }
}
