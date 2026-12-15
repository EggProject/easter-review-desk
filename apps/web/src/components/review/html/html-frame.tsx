import type { Ref } from "react"
import { cn } from "cn"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"

export interface HtmlEntryTarget {
  readonly entryUrl: string
  readonly entryPath: string
  readonly htmlOrigin: string
  readonly reviewId: string
  readonly round: number
}

export function resolveHtmlEntryUrl({
  entryUrl,
  entryPath,
  htmlOrigin,
  reviewId,
  round,
}: HtmlEntryTarget): string | undefined {
  try {
    const origin = new URL(htmlOrigin)
    if (
      (origin.protocol !== "http:" && origin.protocol !== "https:") ||
      origin.href !== `${origin.origin}/` ||
      entryPath === ""
    ) {
      return undefined
    }

    const path = entryPath.split("/").map(encodeURIComponent).join("/")
    const canonical = `${origin.origin}/html/${encodeURIComponent(reviewId)}/${String(round)}/${path}`
    return entryUrl === canonical ? canonical : undefined
  } catch {
    return undefined
  }
}

export type HtmlFrameProps = {
  src: string | undefined
  title: string
  width: number | "fit"
  className?: string
  tabIndex?: number
  ref?: Ref<HTMLIFrameElement>
  onLoad?: () => void
}

export function HtmlFrame({
  src,
  title,
  width,
  className,
  tabIndex,
  ref,
  onLoad,
}: HtmlFrameProps) {
  if (src === undefined) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>A HTML csomag belépési oldala nem érhető el</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <ScrollArea className="w-full">
      <div className={cn("w-fit border", width === "fit" && "w-full")}>
        <iframe
          ref={ref}
          src={src}
          sandbox="allow-scripts"
          title={title}
          tabIndex={tabIndex}
          onLoad={onLoad}
          className={cn(
            "block h-[70vh]",
            width === "fit" && "w-full",
            className
          )}
          style={
            width === "fit" ? undefined : { width: width }
          }
        />
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
