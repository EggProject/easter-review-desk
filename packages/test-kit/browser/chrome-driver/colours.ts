import { expect } from "@playwright/test"
import type { SampleColour } from "./capture.ts"

export interface RecordedColour {
  readonly point: string
  readonly x: number
  readonly y: number
  readonly colour: string
}

export function isRecordedColour(value: unknown): value is RecordedColour {
  return (
    typeof value === "object" &&
    value !== null &&
    "point" in value &&
    typeof value.point === "string" &&
    "x" in value &&
    typeof value.x === "number" &&
    "y" in value &&
    typeof value.y === "number" &&
    "colour" in value &&
    typeof value.colour === "string" &&
    /^#[0-9a-f]{6}$/.test(value.colour)
  )
}

export function parseRecordedColours(value: unknown): readonly RecordedColour[] {
  if (!Array.isArray(value)) throw new Error("the recorded colours are not an array")
  const recorded: RecordedColour[] = []
  for (const entry of value) {
    if (!isRecordedColour(entry)) throw new Error(`an invalid recorded colour: ${JSON.stringify(entry)}`)
    recorded.push(entry)
  }
  return recorded
}

export function assertSampleColours(actual: readonly SampleColour[], recorded: readonly RecordedColour[]): void {
  expect(actual).toEqual(recorded.map(({ point, colour }) => ({ point, colour })))
}
