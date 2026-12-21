import { readFileSync } from "node:fs"
import { source } from "../paths.ts"
import type { NasKey } from "./nas-fields.ts"

const lines = readFileSync(source("nasExample"), "utf8").split("\n")
const assignment = /^[A-Z][A-Z0-9_]*=/

// The explanation of a key: the comment block above it in the example file, shared by the keys under one block.
export function keyHelp(key: NasKey): readonly string[] {
  let index = lines.findIndex((line) => line.startsWith(`${key}=`)) - 1
  while (index >= 0 && assignment.test(lines[index] ?? "")) index--
  const help: string[] = []
  for (; index >= 0 && (lines[index] ?? "").startsWith("# "); index--) help.unshift((lines[index] ?? "").slice(2))
  return help
}
