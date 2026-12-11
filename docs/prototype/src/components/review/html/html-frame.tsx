import { cn } from "cn"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { bundleDocument } from "@/lib/html-view"
import type { HtmlBundle } from "@/lib/types"

export function HtmlFrame({
  bundle,
  title,
  width,
  className,
  tabIndex,
}: {
  bundle: HtmlBundle
  title: string
  width: number | "fit"
  className?: string
  tabIndex?: number
}) {
  const frame = (
    <iframe
      srcDoc={bundleDocument(bundle)}
      sandbox="allow-scripts"
      title={title}
      tabIndex={tabIndex}
      className={cn(
        "block h-[70vh] border",
        width === "fit" && "w-full",
        className
      )}
      style={width === "fit" ? undefined : { width }}
    />
  )
  if (width === "fit") return frame
  return (
    <ScrollArea className="w-full">
      {frame}
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
