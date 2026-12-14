export type TextSide = "before" | "after"

export type DiffPart = { type: "same" | "removed" | "added"; text: string }

export type WordDiff = DiffPart[]

function splitWords(text: string): string[] {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/) : []
}

function commonSubsequenceLengths(
  before: string[],
  after: string[]
): number[][] {
  const lengths = Array.from({ length: before.length + 1 }, () =>
    Array<number>(after.length + 1).fill(0)
  )
  for (let i = before.length - 1; i >= 0; i -= 1) {
    const row = lengths[i]
    const next = lengths[i + 1]
    if (!row || !next) continue
    for (let j = after.length - 1; j >= 0; j -= 1) {
      row[j] =
        before[i] === after[j]
          ? 1 + (next[j + 1] ?? 0)
          : Math.max(next[j] ?? 0, row[j + 1] ?? 0)
    }
  }
  return lengths
}

function walkDiff(
  before: string[],
  after: string[],
  lengths: number[][]
): DiffPart[] {
  const parts: DiffPart[] = []
  let i = 0
  let j = 0
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      parts.push({ type: "same", text: before[i] ?? "" })
      i += 1
      j += 1
      continue
    }

    const removed: string[] = []
    const added: string[] = []
    while (i < before.length || j < after.length) {
      if (i < before.length && j < after.length && before[i] === after[j]) break

      const nextRow = lengths[i + 1]
      const row = lengths[i]
      if (
        j === after.length ||
        (i < before.length && (nextRow?.[j] ?? 0) >= (row?.[j + 1] ?? 0))
      ) {
        removed.push(before[i] ?? "")
        i += 1
      } else {
        added.push(after[j] ?? "")
        j += 1
      }
    }
    if (removed.length) parts.push({ type: "removed", text: removed.join(" ") })
    if (added.length) parts.push({ type: "added", text: added.join(" ") })
  }
  return parts
}

function mergeDiffParts(parts: DiffPart[]): DiffPart[] {
  const merged: DiffPart[] = []
  for (const part of parts) {
    const previous = merged.at(-1)
    if (previous?.type === part.type) {
      previous.text += ` ${part.text}`
    } else {
      merged.push({ ...part })
    }
  }
  return merged
}

export function wordDiff(before: string, after: string): WordDiff {
  const beforeWords = splitWords(before)
  const afterWords = splitWords(after)
  const lengths = commonSubsequenceLengths(beforeWords, afterWords)
  return mergeDiffParts(walkDiff(beforeWords, afterWords, lengths))
}

export function diffStats(parts: WordDiff): { removed: number; added: number } {
  const count = (type: "removed" | "added") =>
    parts
      .filter((part) => part.type === type)
      .reduce((sum, part) => sum + part.text.split(/\s+/).length, 0)
  return { removed: count("removed"), added: count("added") }
}

export function sideParts(parts: WordDiff, side: TextSide): DiffPart[] {
  return parts.filter(
    (part) =>
      part.type === "same" ||
      part.type === (side === "before" ? "removed" : "added")
  )
}
