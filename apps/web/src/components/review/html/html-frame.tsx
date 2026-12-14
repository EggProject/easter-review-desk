import type { Ref } from "react"
import { cn } from "cn"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import type { HtmlBundle } from "@easter-review-desk-mcp/contract/domain/media"

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"])

export interface HtmlEntryTarget {
  readonly entryUrl: string | undefined
  readonly htmlOrigin: string
  readonly reviewId: string
  readonly round: number | undefined
  readonly bundle: Pick<HtmlBundle, "entry" | "files">
}

function parseServingOrigin(htmlOrigin: string): URL | undefined {
  const trimmed = htmlOrigin.trim()
  if (trimmed === "") return undefined
  try {
    const url = new URL(trimmed)
    if (!ALLOWED_PROTOCOLS.has(url.protocol) || url.origin === "null") {
      return undefined
    }
    if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
      return undefined
    }
    return url
  } catch {
    return undefined
  }
}

function decodePathSegments(pathname: string): string[] | undefined {
  const raw = pathname.split("/")
  const decoded: string[] = []
  for (const part of raw) {
    try {
      decoded.push(decodeURIComponent(part))
    } catch {
      return undefined
    }
  }
  return decoded
}

export function resolveHtmlEntryUrl({
  entryUrl,
  htmlOrigin,
  reviewId,
  round,
  bundle,
}: HtmlEntryTarget): string | undefined {
  const originUrl = parseServingOrigin(htmlOrigin)
  if (originUrl === undefined) return undefined

  const trimmedReviewId = reviewId.trim()
  if (
    trimmedReviewId === "" ||
    round === undefined ||
    !Number.isInteger(round) ||
    round <= 0
  ) {
    return undefined
  }

  const entry = bundle.entry.trim()
  if (entry === "" || !Object.hasOwn(bundle.files, entry)) return undefined
  const mediaPath = bundle.files[entry]?.trim()
  if (mediaPath === undefined || mediaPath === "") return undefined

  const normalizedEntry = entry.replace(/^\.\//, "")
  if (
    normalizedEntry === "" ||
    normalizedEntry.split("/").some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    return undefined
  }

  const candidateText = entryUrl?.trim()
  if (candidateText === undefined || candidateText === "") return undefined

  let candidate: URL
  try {
    candidate = new URL(candidateText)
  } catch {
    return undefined
  }

  if (
    !ALLOWED_PROTOCOLS.has(candidate.protocol) ||
    candidate.origin !== originUrl.origin
  ) {
    return undefined
  }

  const segments = decodePathSegments(candidate.pathname)
  if (
    segments === undefined ||
    segments.length < 5 ||
    segments[0] !== "" ||
    segments[1] !== "html" ||
    segments[2] !== trimmedReviewId ||
    segments[3] !== String(round)
  ) {
    return undefined
  }

  const rest = segments.slice(4)
  if (
    rest.some(
      (segment) =>
        segment === "" ||
        segment === "." ||
        segment === ".." ||
        segment.includes("/") ||
        segment.includes("\\")
    )
  ) {
    return undefined
  }

  const restPath = rest.join("/")
  if (restPath !== normalizedEntry && !restPath.endsWith(`/${normalizedEntry}`)) {
    return undefined
  }

  return candidate.href
}

function normalizeWidth(width: number | "fit"): number | "fit" {
  if (width === "fit") return "fit"
  return Number.isFinite(width) && width > 0 ? width : "fit"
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
