import { min } from "./geometry/math.ts"

// The sheet reaches slightly past every screen edge, so its cut edge is hidden at rest.
export const BLEED = 2

// In CSS pixels, with the device pixels in one of them.
export const readScreen = () => ({ width: innerWidth, height: innerHeight, ratio: min(devicePixelRatio, 2) })
export type Screen = ReturnType<typeof readScreen>
