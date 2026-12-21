import { readFile } from "node:fs/promises"
import { Array as Arr, Predicate } from "effect"

const snapshotFile = new URL("./fixtures/snapshot.json", import.meta.url)

export interface CheckoutWidthShot {
  readonly id: string
  readonly src: string
  readonly width: number
  readonly measuredWidth: number
}

export function isCheckoutWidthShot(value: unknown): value is CheckoutWidthShot {
  return (
    Predicate.isObject(value) &&
    typeof value.id === "string" &&
    typeof value.src === "string" &&
    value.width === 390 &&
    value.measuredWidth === 400
  )
}

export async function readCheckoutWidthShot(): Promise<CheckoutWidthShot> {
  const parsed: unknown = JSON.parse(await readFile(snapshotFile, "utf8"))
  if (!Predicate.isObject(parsed) || !Arr.isArray(parsed.reviews)) {
    throw new Error("the inbox fixture snapshot has no review array")
  }
  const review = parsed.reviews.find((entry) => Predicate.isObject(entry) && entry.id === "r-checkout1")
  if (!Predicate.isObject(review) || !Arr.isArray(review.sides)) {
    throw new Error("the fixture checkout review has no sides")
  }
  for (const side of review.sides) {
    if (!Predicate.isObject(side) || !Arr.isArray(side.shots)) continue
    const shot = side.shots.find(isCheckoutWidthShot)
    if (shot) {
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
