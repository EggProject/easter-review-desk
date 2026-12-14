export const parseRange = (value: string | undefined, size: number) => {
  const match = value?.match(/^bytes=(\d+)-(\d*)$/)
  if (match === undefined || match === null) return undefined
  const start = BigInt(match[1] ?? "0")
  const end = match[2] === "" ? undefined : BigInt(match[2] ?? "0")
  if (end !== undefined && end < start) return undefined
  if (start >= BigInt(size)) return { start: size, end: size - 1 }
  return { start: Number(start), end: end === undefined || end >= BigInt(size) ? size - 1 : Number(end) }
}
