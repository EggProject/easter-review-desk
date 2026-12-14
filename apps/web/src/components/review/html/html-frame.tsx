import type { Ref } from "react"
import { cn } from "cn"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import type { HtmlBundle } from "@easter-review-desk-mcp/contract/domain/media"

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"])

export function resolveBundleEntryUrl(
  bundle: Pick<HtmlBundle, "entry" | "files">,
  htmlOrigin?: string
): string | undefined {
  const entry = bundle.entry.trim()
  if (entry === "") return undefined
  const resource = bundle.files[entry]?.trim()
  if (resource === undefined || resource === "") return undefined
  try {
    const trimmedOrigin = htmlOrigin?.trim()
    const base =
      trimmedOrigin !== undefined && trimmedOrigin !== ""
        ? trimmedOrigin
        : typeof window !== "undefined"
          ? window.location.href
          : undefined
    const url =
      base !== undefined ? new URL(resource, base) : new URL(resource)
    return ALLOWED_PROTOCOLS.has(url.protocol) ? url.href : undefined
  } catch {
    return undefined
  }
}

function normalizeWidth(width: number | "fit"): number | "fit" {
  if (width === "fit") return "fit"
  return Number.isFinite(width) && width > 0 ? width : "fit"
}

export type HtmlFrameProps = {
  bundle: HtmlBundle
  title: string
  width: number | "fit"
  htmlOrigin?: string
  className?: string
  tabIndex?: number
  ref?: Ref<HTMLIFrameElement>
  onLoad?: () => void
}

export function HtmlFrame({
  bundle,
  title,
  width,
  htmlOrigin,
  className,
  tabIndex,
  ref,
  onLoad,
}: HtmlFrameProps) {
  const src = resolveBundleEntryUrl(bundle, htmlOrigin)
  const resolvedWidth = normalizeWidth(width)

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
      <div className={cn("w-fit border", resolvedWidth === "fit" && "w-full")}>
        <iframe
          ref={ref}
          src={src}
          sandbox="allow-scripts"
          title={title}
          tabIndex={tabIndex}
          onLoad={onLoad}
          className={cn(
            "block h-[70vh]",
            resolvedWidth === "fit" && "w-full",
            className
          )}
          style={
            resolvedWidth === "fit" ? undefined : { width: resolvedWidth }
          }
        />
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
