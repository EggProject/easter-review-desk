import { useState } from "react"
import type { HtmlBundle, Marker } from "@/lib/types"
import { HtmlFrame } from "./html-frame"
import { HtmlWidthToggle } from "./html-width-toggle"
import { OpenInTabButton } from "./open-in-tab"

export function VariantHtml({
  bundle,
  title,
  marks,
}: {
  bundle: HtmlBundle
  title: string
  marks?: Marker[]
}) {
  const [width, setWidth] = useState<number | "fit">("fit")
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <HtmlWidthToggle
          widths={bundle.widths}
          width={width}
          onChange={setWidth}
        />
        <OpenInTabButton bundle={bundle} label={title} />
      </div>
      <HtmlFrame bundle={bundle} title={title} width={width} marks={marks} />
    </div>
  )
}
