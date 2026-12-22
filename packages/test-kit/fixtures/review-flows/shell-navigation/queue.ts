import { flows, viewport } from "../../../browser/review-flows/config.ts"
export const queue = {
  clock: "2026-12-11T21:30:00+01:00",
  colorScheme: flows.colorScheme,
  viewport: viewport,
  groups: [
    ["r-admin-batch"],
    ["r-cart", "r-checkout1", "r-cart-old-new-html", "r-cart-layout-html", "r-cart-html"],
    ["r-audio", "r-skeleton-video"],
    ["r-price", "r-carousel", "r-menu"],
    ["r-shipping-text"],
  ],
} as const
