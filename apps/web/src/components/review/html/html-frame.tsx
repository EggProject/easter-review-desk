import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { bundlePath } from "@easter-review-desk/frame-messages/frame-messages"
import { useImperativeHandle, type Ref } from "react"
import { cn } from "cn"
import { ErrorState } from "@/components/error-state"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { useHtmlFrame, type HtmlFrameMarks } from "./use-html-frame"
import { useHtmlScheme } from "./html-scheme"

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
  const { t } = useTranslation("web")
  const { iframe, load, post } = useHtmlFrame(src, marks)
  const { mode } = useHtmlScheme()
  useImperativeHandle(ref, () => ({
    element: () => iframe.current,
    focus: () => iframe.current?.focus(),
    reveal: (id) => post.current?.({ desk: "reveal", id }),
  }), [iframe, post])
  if (src === undefined) {
    return (
      <ErrorState
        title={t("editors.html.entryMissing")}
        description={t("editors.html.entryHint")}
      />
    )
  }

  return (
    <ScrollArea className="w-full">
      <div className={cn("w-fit border", width === "fit" && "w-full")}>
        <iframe
          ref={iframe}
          data-frame-mode={mode}
          src={src}
          sandbox="allow-scripts allow-same-site-none-cookies"
          title={title}
          tabIndex={tabIndex}
          onLoad={() => load.current?.()}
          className={cn(
            "review-frame block h-[70vh]",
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
