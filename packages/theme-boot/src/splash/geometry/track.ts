import { max, min } from "./math.ts"

type Key = readonly [time: number, value: number]
export type Track = readonly [Key, ...Key[]]

// 0 at the start, 1 at the end, eased in between.
export function smooth(start: number, end: number, at: number) {
  const share = max(0, min(1, (at - start) / (end - start)))
  return share * share * (3 - 2 * share)
}

export function track(keys: Track, time: number) {
  let [start, from] = keys[0]
  if (time < start) return from
  for (const [end, to] of keys) {
    if (time < end) {
      const share = (time - start) / (end - start)
      return from + (to - from) * share * share * (3 - 2 * share)
    }
    start = end
    from = to
  }
  return from
}

// Monotone cubic through rising [time, value] keys: speed changes smoothly and never runs backwards.
export function remap(keys: Track, time: number) {
  const next = keys.findIndex(([at]) => time < at)
  const [before, start, end, after] = [next - 2, next - 1, next, next + 1].map(index => keys[index])
  if (!start || !end) return (keys.at(-1) ?? keys[0])[1]
  const slope = (from: Key, to: Key) => (to[1] - from[1]) / (to[0] - from[0])
  const tangent = (first: number, second: number) => 2 * first * second / (first + second)
  // The simulation starts from rest by itself, so the first key keeps its speed. The last one ends in rest.
  const own = slope(start, end), leaving = before ? tangent(slope(before, start), own) : own, arriving = after ? tangent(own, slope(end, after)) : 0
  const width = end[0] - start[0], share = (time - start[0]) / width, squared = share * share, cubed = squared * share
  return start[1] * (2 * cubed - 3 * squared + 1) + end[1] * (3 * squared - 2 * cubed)
    + width * (leaving * (cubed - 2 * squared + share) + arriving * (cubed - squared))
}
