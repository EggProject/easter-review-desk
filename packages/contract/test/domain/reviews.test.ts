import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Review } from "@easter-review-desk/domain-schemas/review"

const shot = { id: "shot", src: "image.png", width: 100, measuredWidth: 100, height: 200, capturedAt: "2026-01-01", commit: "abc" }
const bundle = { id: "bundle", flavor: "mockup", entry: "index.html", files: { "index.html": "<p>Text</p>" }, widths: [100] }
const a = { id: "a", label: "Before", shots: [shot] }
const b = { id: "b", label: "After", shots: [shot] }
const base = { id: "review", title: "Title", question: "Question", issueKey: "KEY", sessionId: "s-w27", page: "Page", tags: [], status: "waiting-user", createdAt: "2026-01-01", rounds: [], options: [], markers: [], comments: [] }
const samples = [
  { ...base, kind: "before-after", sides: [a, b] },
  { ...base, kind: "spec-vs-result", sides: [a, b] },
  { ...base, kind: "reference-vs-ours", sides: [a, b] },
  { ...base, kind: "single", sides: [a] },
  { ...base, kind: "variants", options: [{ id: "a", label: "Option", description: "Description", recommended: true, bundle }] },
  { ...base, kind: "text", before: { label: "Before", text: "Old" }, after: { label: "After", text: "New" } },
  { ...base, kind: "video", src: "video.mp4" },
  { ...base, kind: "batch", frames: [{ id: "frame", page: "Page", shot }] },
  { ...base, kind: "html", panes: [{ id: "a", label: "Pane", bundle }] },
]
const invalid = [
  { ...samples[0], sides: [a] }, { ...samples[1], sides: [a] }, { ...samples[2], sides: [a] },
  { ...samples[3], sides: [] },
  { ...samples[4], options: [{ id: "a", label: "Option", description: "Description", recommended: true }] },
  { ...samples[5], after: { label: "After" } },
  { ...samples[6], src: 10 },
  { ...samples[7], frames: [{ id: "frame", page: "Page" }] },
  { ...samples[8], panes: [{ id: "a", label: "Pane" }] },
]
const paths = ["[\"sides\"]", "[\"sides\"]", "[\"sides\"]", "[\"sides\"]", "[\"options\"][0][\"shot\"]", "[\"after\"][\"text\"]", "[\"src\"]", "[\"frames\"][0][\"shot\"]", "[\"panes\"][0][\"bundle\"]"]
const recorded: unknown = JSON.parse(readFileSync(new URL("./samples.json", import.meta.url), "utf8"))
const goldens = Schema.decodeUnknownSync(Schema.Array(Schema.Unknown))(recorded)

samples.forEach((sample, index) => {
  it.effect(`${sample.kind} round trips its recorded JSON`, () => Effect.sync(() => {
    const decoded = Schema.decodeUnknownSync(Review)(goldens[index])
    expect(Schema.encodeSync(Review)(decoded)).toStrictEqual(goldens[index])
  }))
  it.effect(`${sample.kind} rejects the invalid field path`, () => Effect.sync(() => {
    try {
      Schema.decodeUnknownSync(Review)(invalid[index])
      throw new Error("Expected decoding failure")
    } catch (error) {
      expect(String(error)).toContain(paths[index])
    }
  }))
})

it.effect("checks variant media and the bounds of sides, panes and frames", () => Effect.sync(() => {
  const option = { id: "a", label: "Option", description: "Description", recommended: true }
  expect(() => Schema.decodeUnknownSync(Review)({ ...samples[4], options: [{ ...option, shot }] })).not.toThrow()
  expect(() => Schema.decodeUnknownSync(Review)({ ...samples[4], options: [{ ...option, shot, bundle }] })).toThrow()
  expect(() => Schema.decodeUnknownSync(Review)({ ...samples[0], sides: [a, b, a] })).toThrow()
  expect(() => Schema.decodeUnknownSync(Review)({ ...samples[3], sides: [a, b] })).toThrow()
  expect(() => Schema.decodeUnknownSync(Review)({ ...samples[7], frames: [] })).toThrow()
  const pane = { id: "a", label: "Pane", bundle }
  const decodePanes = (length: number) => Schema.decodeUnknownSync(Review)({
    ...samples[8], panes: Array.from({ length }, () => pane),
  })
  expect(() => decodePanes(contractConfig.minHtmlPanes)).not.toThrow()
  expect(() => decodePanes(contractConfig.maxHtmlPanes)).not.toThrow()
  expect(() => decodePanes(contractConfig.minHtmlPanes - 1)).toThrow()
  expect(() => decodePanes(contractConfig.maxHtmlPanes + 1)).toThrow()
}))
