import { expect } from "@playwright/test"
import type { settings } from "./config.ts"

export function assertFrameQuality(
  psnrs: Readonly<{ at2: number, at3: number, at4: number }>,
  limits: Pick<typeof settings, "selectedMinDb" | "neighborMaxDb">,
) {
  expect(psnrs.at3).toBeGreaterThanOrEqual(limits.selectedMinDb)
  expect(psnrs.at2).toBeLessThanOrEqual(limits.neighborMaxDb)
  expect(psnrs.at4).toBeLessThanOrEqual(limits.neighborMaxDb)
}
