import type { HtmlAnchor, MarkColor } from "../domain/mark.ts"

export type Rect = { x: number; y: number; w: number; h: number }

export type FrameMessage =
  | { desk: "ready" }
  | { desk: "status"; width: number; found: string[] }
  | ({ desk: "draft"; anchor: HtmlAnchor; width: number; view: Rect } & Rect)
  | { desk: "draft-cancel" }

export type DeskMessage =
  | {
      desk: "marks"
      visible: boolean
      marks: ({
        id: string
        n: number
        selector: string
        selected: boolean
        color?: MarkColor
      } & Rect)[]
      draft: ({ selector: string } & Rect) | null
    }
  | { desk: "mode"; picking: boolean }
  | { desk: "reveal"; id: string }
