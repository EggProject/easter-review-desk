import type { HtmlPane } from "@easter-review-desk/domain-schemas/media"
import type { FrameMessage } from "@easter-review-desk/frame-messages/frame-messages"

export type FrameDraft = Extract<FrameMessage, { desk: "draft" }>
export type HtmlDraft = { sideId: HtmlPane["id"]; htmlPage: string; mark: FrameDraft }
