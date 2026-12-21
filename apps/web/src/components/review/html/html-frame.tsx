import { bundlePath } from "@easter-review-desk/contract/frame/messages"
import { useImperativeHandle, type Ref } from "react"
import { cn } from "cn"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { useHtmlFrame, type HtmlFrameMarks } from "./use-html-frame"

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

    const canonical = origin.origin + bundlePath(reviewId, round, entryPath)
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
  marks?: HtmlFrameMarks
  ref?: Ref<HtmlFrameHandle>
}

export type HtmlFrameHandle = {
  element(): HTMLIFrameElement | null
  focus(): void
  reveal(id: string): void
}

export function HtmlFrame({
  src,
  title,
  width,
  className,
  tabIndex,
  ref,
  marks,
}: HtmlFrameProps) {
  const { iframe, load, post } = useHtmlFrame(src, marks)
  useImperativeHandle(ref, () => ({
    element: () => iframe.current,
    focus: () => iframe.current?.focus(),
    reveal: (id) => post.current?.({ desk: "reveal", id }),
  }), [iframe, post])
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
          ref={iframe}
          src={src}
          sandbox="allow-scripts allow-same-site-none-cookies"
          title={title}
          tabIndex={tabIndex}
          onLoad={() => load.current?.()}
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
