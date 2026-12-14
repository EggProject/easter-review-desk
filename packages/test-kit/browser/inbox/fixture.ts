import { readFile } from "node:fs/promises"

const snapshotFile = new URL("./fixtures/snapshot.json", import.meta.url)

export interface CheckoutWidthShot {
  readonly id: string
  readonly src: string
  readonly width: number
  readonly measuredWidth: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function field(value: Record<string, unknown>, name: string): unknown {
  return Object.entries(value).find(([key]) => key === name)?.[1]
}

function isCheckoutWidthShot(value: unknown): value is CheckoutWidthShot {
  if (!isRecord(value)) return false
  const width = field(value, "width")
  const measuredWidth = field(value, "measuredWidth")
  return (
    typeof field(value, "id") === "string" &&
    typeof field(value, "src") === "string" &&
    typeof width === "number" &&
    typeof measuredWidth === "number"
  )
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function findCheckoutReview(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error("the inbox fixture snapshot is not an object")
  const reviews = field(value, "reviews")
  if (!isUnknownArray(reviews)) throw new Error("the inbox fixture snapshot has no reviews")
  const review = reviews.find((entry) => isRecord(entry) && field(entry, "id") === "r-checkout1")
  if (!isRecord(review)) throw new Error("the inbox fixture snapshot has no checkout review")
  return review
}

export async function readCheckoutWidthShot(): Promise<CheckoutWidthShot> {
  const parsed: unknown = JSON.parse(await readFile(snapshotFile, "utf8"))
  const review = findCheckoutReview(parsed)
  const sides = field(review, "sides")
  if (!Array.isArray(sides)) throw new Error("the checkout review has no sides")
  for (const side of sides) {
    if (!isRecord(side)) continue
    const shots = field(side, "shots")
    if (!Array.isArray(shots)) continue
    const shot = shots.find(isCheckoutWidthShot)
    if (shot && shot.width === 390 && shot.measuredWidth === 400) {
      return {
        id: shot.id,
        src: shot.src,
        width: shot.width,
        measuredWidth: shot.measuredWidth,
      }
    }
  }
  throw new Error("the checkout review has no 390/400 width shot")
}
