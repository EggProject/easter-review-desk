import type { config } from "./config.ts"
import type { ImageView } from "./lib/image-view.ts"

export type { ImageView }
export type ImageSize = typeof config.image.zoom

export type ToolbarProps = {
  widths: number[]
  width: number
  setWidth: (value: number) => void
  paired: boolean
  view: ImageView
  setView: (value: ImageView) => void
  size: ImageSize
  setSize: (value: ImageSize) => void
  draftOpen: boolean
  marks: {
    visible: boolean
    setVisible: (visible: boolean) => void
    drawing: boolean
    toggleDrawing: (pressed: boolean) => void
    canDraw: boolean
    canToggleVisible: boolean
  }
}
