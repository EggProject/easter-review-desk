import type { Html } from "effect/ui/html"
import type { View } from "effect/ui"

export const Breadcrumb = <Message>(h: Html.Tags<Message>, label: string) =>
  h.nav.attr("data-slot", "breadcrumb").attr("aria-label", label)

export const BreadcrumbList = <Message>(h: Html.Tags<Message>) =>
  h.ol.attr("data-slot", "breadcrumb-list").class("review-desk-breadcrumb-list")

export const BreadcrumbItem = <Message>(h: Html.Tags<Message>) =>
  h.li.attr("data-slot", "breadcrumb-item").class("review-desk-breadcrumb-item")

export const BreadcrumbLink = <Message>(h: Html.Tags<Message>, href: string) =>
  h.a.attr("data-slot", "breadcrumb-link").attr("href", href).class("review-desk-breadcrumb-link")

export const BreadcrumbPage = <Message>(h: Html.Tags<Message>) =>
  h.span.attr("data-slot", "breadcrumb-page").attr("role", "link")
    .attr("aria-disabled", "true").attr("aria-current", "page").class("review-desk-breadcrumb-page")

function icon<Message>(h: Html.Tags<Message>) {
  return h.svg.attr("aria-hidden", "true").attr("viewBox", "0 0 24 24")
    .attr("fill", "none").attr("stroke", "currentColor").attr("stroke-width", String(2))
}

export function BreadcrumbSeparator<Message, Requirements = never>(
  h: Html.Tags<Message>,
  content?: View.Input<Message, Requirements>,
) {
  return h.li.attr("data-slot", "breadcrumb-separator").attr("role", "presentation")
    .attr("aria-hidden", "true").class("review-desk-breadcrumb-separator")
    .children(content ?? icon(h).children(h.path.attr("d", "m9 18 6-6-6-6")))
}

export function BreadcrumbEllipsis<Message>(h: Html.Tags<Message>, more: string) {
  return h.span.attr("data-slot", "breadcrumb-ellipsis").attr("role", "presentation")
    .attr("aria-hidden", "true").class("review-desk-breadcrumb-ellipsis").children(
      icon(h).children([12, 19, 5].map(x =>
        h.circle.attr("cx", String(x)).attr("cy", String(12)).attr("r", String(1)),
      )),
      h.span.class("review-desk-breadcrumb-more").children(more),
    )
}
