import type { Html } from "effect/ui/html"

export interface LogoImages {
  readonly logo: string
  readonly inverseLogo: string
  readonly mark: string
}

export function ReviewDeskLogo<Message>(h: Html.Tags<Message>, options: {
  readonly images: LogoImages
  readonly variant: "mark" | "wordmark"
}) {
  const { images, variant } = options
  const root = h.svg.class("review-desk-logo").attr("aria-hidden", "true").attr("fill", "none")
  const image = h.image.attr("width", "100%").attr("height", "100%")
  if (variant === "mark") {
    return root.attr("viewBox", "0 0 128 128").children(image.attr("href", images.mark))
  }
  return root.attr("viewBox", "0 0 538 128").children(
    image.attr("href", images.logo).class("review-desk-logo-normal"),
    image.attr("href", images.inverseLogo).class("review-desk-logo-inverse"),
  )
}
