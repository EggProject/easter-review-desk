// The six fields accepted by resticker's go-cron, including lists, ranges and steps.
const fields: readonly [number, number, string?][] = [
  [0, 59], [0, 59], [0, 23], [1, 31],
  [1, 12, "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC"],
  [0, 6, "SUN MON TUE WED THU FRI SAT"],
]

export function validCron(value: string): boolean {
  const parts = value.toUpperCase().split(" ")
  return parts.length === fields.length && fields.every(([min, max, names], index) => {
    const number = (text: string) => /^\d+$/.test(text) ? Number(text) : min + (names?.split(" ").indexOf(text) ?? -1)
    return parts[index]?.split(",").every((part) => {
      const match = /^(\*|\?|[A-Z]+|\d+)(?:-([A-Z]+|\d+))?(?:\/(\d+))?$/.exec(part)
      if (!match?.[1] || (match[3] !== undefined && Number(match[3]) === 0)) return false
      if (match[1] === "*" || match[1] === "?") return match[2] === undefined
      const start = number(match[1])
      const end = match[2] === undefined ? start : number(match[2])
      return min <= start && start <= end && end <= max
    })
  })
}
