import { Effect } from "effect"
import { expect } from "@effect/vitest"

// Compares a transcript with its golden file, after replacing the values that change per run with fixed marks.
// The golden files live in test/goldens; vitest -u writes them, CI only compares.
export const golden = (name: string, lines: readonly string[], marks: Readonly<Record<string, string>>) => {
  const text = lines.map((line) => Object.entries(marks).reduce((current, [value, mark]) => current.replaceAll(value, mark), line).trimEnd()).join("\n") + "\n"
  return Effect.promise(() => expect(text).toMatchFileSnapshot(`../goldens/${name}.txt`))
}
