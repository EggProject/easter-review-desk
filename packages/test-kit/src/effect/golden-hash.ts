import { strictEqual } from "node:assert/strict"
import { createHash } from "node:crypto"

export function assertGoldenHash(actual: Uint8Array, expected: string): void {
  strictEqual(createHash("sha256").update(actual).digest("hex"), expected)
}
