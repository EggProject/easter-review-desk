import { readFileSync } from "node:fs"
import type { NasKey } from "./nas-fields.ts"

const assignment = /^[A-Z][A-Z0-9_]*=/

// The explanation of a key: the comment block above it in the example file, shared by the keys under one block.
export function exampleHelp(example: string) {
  let lines: readonly string[] | undefined
  return (key: NasKey): readonly string[] => {
    lines ??= readFileSync(example, "utf8").split("\n")
    let index = lines.findIndex((line) => line.startsWith(`${key}=`)) - 1
    while (index >= 0 && assignment.test(lines[index] ?? "")) index--
    const help: string[] = []
    for (; index >= 0 && (lines[index] ?? "").startsWith("# "); index--) help.unshift((lines[index] ?? "").slice(2))
    return help
  }
}
