import { useMemo } from "react"
import type { Ref } from "react"
import { cn } from "cn"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { useHtmlFrame } from "./use-html-frame"
import { framedDocument } from "@/lib/html-view"
import type { HtmlAnchor, HtmlBundle, MarkPicture, Marker } from "@/lib/types"

export type Target = {
  selector: string
  x: number
  y: number
  w: number
  h: number
}
type Draft = {
  anchor: HtmlAnchor
  width: number
  x: number
  y: number
  w: number
  h: number
}
export interface HtmlFrameHandle {
  focus(): void
  reveal(markId: string): void
  capture(target: Target): Promise<MarkPicture | null>
}
export type HtmlFrameProps = {
  bundle: HtmlBundle
  title: string
  width: number | "fit"
  className?: string
  tabIndex?: number
  ref?: Ref<HtmlFrameHandle>
  marks?: Marker[]
  selectedId?: string
  draft?: Target | null
  marksVisible?: boolean
  picking?: boolean
  onDraft?(draft: Draft): void
  onDraftCancel?(): void
  onStatus?(status: { width: number; found: string[] }): void
}
export function HtmlFrame(props: HtmlFrameProps) {
  const { bundle, title, width, className, tabIndex } = props
  const { iframe, sync } = useHtmlFrame(props)
  const srcDoc = useMemo(() => framedDocument(bundle), [bundle])
  return (
    <ScrollArea className="w-full">
      <div className={cn("w-fit border", width === "fit" && "w-full")}>
        <iframe
          ref={iframe}
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          title={title}
          tabIndex={tabIndex}
          onLoad={sync}
          className={cn(
            "block h-[70vh]",
            width === "fit" && "w-full",
            className
          )}
          style={width === "fit" ? undefined : { width }}
        />
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
