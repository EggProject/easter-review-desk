export function captureWait(starts: readonly number[], now: number): number {
  const [latest = now, previous = -Infinity] = [...starts].sort((a, b) => b - a)
  return Math.max(0, latest - now, previous + 1000 - now)
}
