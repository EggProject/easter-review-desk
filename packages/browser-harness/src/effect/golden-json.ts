import { deepStrictEqual } from "node:assert/strict"

export function assertGoldenJson(actual: unknown, expected: unknown): void {
  deepStrictEqual(actual, expected)
}
