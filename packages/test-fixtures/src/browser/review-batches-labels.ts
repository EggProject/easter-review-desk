import { batchProgress, type BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import type { BatchScreenLabels } from "@easter-review-desk/screen-batch/batch"
import { markSampleLabels } from "./review-marks-labels.ts"
import type { TFunction } from "@easter-review-desk/translations/translations"
import type { BatchToolbarLabels, FrameGridLabels, VerdictLabels } from "@easter-review-desk/ui-batch-parts/batch-parts"
import type { DecidedFramesLabels } from "@easter-review-desk/ui-decided-frames/decided-frames"
import type { FrameCommentLabels } from "@easter-review-desk/ui-frame-comment/frame-comment"
import type { OkQuestionLabels } from "@easter-review-desk/ui-ok-question/ok-question"

export function batchLabels(translate: TFunction<"web">) {
  const verdict: VerdictLabels = {
    ok: translate("editors.batch.ok"),
    needsChange: translate("editors.batch.needsChange"),
  }
  const toolbar: BatchToolbarLabels = {
    width: translate("editors.batch.width"),
    all: translate("editors.batch.all"),
  }
  const grid: FrameGridLabels = {
    verdict,
    empty: translate("editors.batch.empty"),
    active: translate("editors.batch.active"),
    select: translate("editors.batch.select"),
  }
  const decided: DecidedFramesLabels = {
    verdict,
    returnToEditor: translate("editors.batch.return"),
    close: translate("editors.close"),
    noneReviewed: translate("editors.batch.noneReviewed"),
  }
  const comment: FrameCommentLabels = {
    title: translate("editors.batch.comment"),
    hint: translate("editors.batch.commentHint"),
    save: translate("editors.batch.saveComment"),
    cancel: translate("editors.cancel"),
  }
  const question: OkQuestionLabels = {
    clearComment: translate("editors.batch.clearComment"),
    clearBoth: translate("editors.batch.clearBoth"),
    clearMarks: translate("editors.batch.clearMarks"),
    clearHint: translate("editors.batch.clearHint"),
    cancel: translate("editors.cancel"),
    confirm: translate("editors.batch.confirmDelete"),
  }
  return { toolbar, grid, decided, comment, question }
}

export function batchScreenText(translate: TFunction<"web">, review: BatchReview) {
  const { toolbar, grid, decided, comment, question } = batchLabels(translate)
  const { total, change, open } = batchProgress(review)
  const text = (value: string) => value.replace(/<\/?part>/gu, "")
  const labels: BatchScreenLabels = {
    toolbar,
    grid,
    detail: {
      ...grid.verdict,
      change: translate("editors.batch.change"),
      markNote: translate("editors.mark.note"),
      drawHint: translate("editors.batch.draw"),
      comment,
      markList: {
        ...markSampleLabels(translate, review.markers, review.frames[0].shot.width).list,
        empty: translate("editors.batch.noMarks"),
      },
      question,
    },
    result: {
      restOk: translate("editors.batch.restOk"),
      finish: translate("editors.batch.finish"),
      decided,
    },
  }
  return {
    labels,
    progressLabel: text(translate("editors.batch.progress", { reviewed: total - open, total, count: change })),
    formatWidth: (width: number) => translate("editors.pixels", { width }),
    formatFrameLabel: (page: string, width: number) => translate("editors.frame", { page, width }),
    formatSelectLabel: (page: string, width: number) => translate("editors.batch.selectLabel", { page, width }),
    formatMarkTarget: (n: number, label: string) => translate("editors.mark.target", { n, label }),
    formatMarkText: (n: number) => translate("editors.mark.text", { n }),
    formatMarkEditLabel: (n: number) => translate("editors.mark.editLabel", { n }),
    formatMarkDeleteLabel: (n: number) => translate("editors.mark.deleteLabel", { n }),
    formatClearBoth: (count: number) => text(translate("editors.batch.clearBoth", { count })),
    formatClearMarks: (count: number) => text(translate("editors.batch.clearMarks", { count })),
    formatRemaining: (count: number) => text(translate("editors.batch.remaining", { count })),
    formatReviewed: (count: number) => text(translate("editors.batch.reviewed", { count })),
    formatZoomLabel: (label: string) => translate("editors.zoom", { label }),
    formatReturnLabel: (page: string, width: number) => translate("editors.batch.returnLabel", { page, width }),
  }
}
