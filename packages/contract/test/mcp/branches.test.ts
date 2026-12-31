import { it } from "@effect/vitest"
import { Effect, type Schema } from "effect"
import { tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import { alter, rejectsAt } from "./payload.ts"
import samples from "./tools.json" with { type: "json" }

const sampleOf = (name: keyof typeof tools, fixture: string) => {
  const sample = samples.cases[name].find((item) => item.name === fixture)
  if (sample === undefined) throw new Error(`Missing golden ${name} ${fixture}`)
  return sample
}
const request = (name: keyof typeof tools, fixture: string) => sampleOf(name, fixture).request

const rejected: ReadonlyArray<{
  name: string
  schema: Schema.Codec<unknown, unknown>
  sample: unknown
  path: ReadonlyArray<string | number>
  replacement: unknown
  errorPath?: ReadonlyArray<string | number>
}> = [
  { name: "ZIP upload on a local single image", schema: tools.review_send.input,
    sample: request("review_send", "one local image of 5000000 bytes"), path: ["upload"], replacement: "/tmp/menu.zip" },
  { name: "ZIP upload on a local video", schema: tools.review_send.input,
    sample: request("review_send", "local video"), path: ["upload"], replacement: "/tmp/clip.zip" },
  { name: "malformed decision timestamp", schema: tools.review_send.result,
    sample: sampleOf("review_send", "ZIP with multi-file media only").response,
    path: ["structuredContent", "previousDecisions", 0, "at"], replacement: "2026-02-31T10:00:00Z" },
  { name: "malformed submission timestamp", schema: tools.submissions_list.result,
    sample: sampleOf("submissions_list", "unfiltered list").response,
    path: ["structuredContent", "submissions", 0, "sentAt"], replacement: "2026-03-02" },
  { name: "HTML bundle folder outside the archive", schema: tools.review_send.input,
    sample: request("review_send", "two HTML options sharing a selector"),
    path: ["options", 0, "bundle", "folder"], replacement: "../first" },
  { name: "unavailable delivery with empty warnings", schema: tools.review_send.result,
    sample: sampleOf("review_send", "saved when delivery is unavailable").response,
    path: ["structuredContent", "warnings"], replacement: [] },
  { name: "an option with a shot and a bundle", schema: tools.review_send.input,
    sample: request("review_send", "picture options and archive current"),
    path: ["options", 0, "bundle"], replacement: { flavor: "prototype", folder: "first", entry: "index.html", widths: [320] } },
  { name: "an archive current with no upload or option media", schema: tools.review_send.input,
    sample: alter(alter(request("review_send", "picture options and archive current"), ["options"], []), ["markers"]),
    path: ["upload"], replacement: undefined },
  { name: "an option shot with no upload or current", schema: tools.review_send.input,
    sample: alter(request("review_send", "picture options and archive current"), ["current"]),
    path: ["upload"], replacement: undefined },
  { name: "an HTML mark on a picture option", schema: tools.review_send.input,
    sample: request("review_send", "picture options and archive current"), path: ["markers", 0],
    errorPath: ["markers", 0, "optionId"],
    replacement: { n: 1, note: "Kosár.", optionId: "plain", anchor: { selector: "#row-apron" } } },
  { name: "a picture mark on an HTML option", schema: tools.review_send.input,
    sample: request("review_send", "two HTML options sharing a selector"), path: ["markers", 0],
    errorPath: ["markers", 0, "optionId"],
    replacement: { n: 4, note: "Kosár.", optionId: "second", x: 0, y: 0.25, w: 1, h: 0.5 } },
  { name: "a nonfinite video mark time", schema: tools.review_annotate.input,
    sample: request("review_annotate", "video mark"), path: ["markers", 0, "time"], replacement: Infinity },
  { name: "a batch with no frames", schema: tools.review_send.input,
    sample: request("review_send", "batch"), path: ["frames"], errorPath: ["frames", 0], replacement: [] },
  { name: "a tool error with no content", schema: tools.review_send.error,
    sample: samples.errors[0]?.response, path: ["content"], errorPath: ["content", 0], replacement: [] },
]

for (const { name, schema, sample, path, replacement, errorPath = path } of rejected) {
  it.effect(`rejects ${name}`, () => Effect.sync(() => {
    rejectsAt(schema, alter(sample, path, replacement), errorPath, name)
  }))
}

it.effect("rejects multiple raw paths for every review upload", () => Effect.sync(() => {
  for (const { name, request } of samples.cases.review_send) {
    if ("upload" in request) {
      rejectsAt(tools.review_send.input, { ...request, upload: ["/tmp/a.png", "/tmp/b.png"] }, ["upload"], name)
    }
  }
}))

it.effect("rejects incomplete correction, ZIP and media branches at their own keys", () => Effect.sync(() => {
  const schema = tools.review_send.input
  const correction = request("review_send", "correction keeps the review ID")
  const single = request("review_send", "one ZIP image of 5000001 bytes")
  const variants = request("review_send", "picture options and archive current")
  const html = request("review_send", "two HTML options sharing a selector")
  const video = request("review_send", "video archive member")
  const pair = request("review_send", "ZIP with multi-file media only")
  rejectsAt(schema, alter(correction, ["summary"]), ["summary"], "correction without summary")
  rejectsAt(schema, alter(correction, ["review_id"]), ["review_id"], "correction without review ID")
  rejectsAt(schema, alter(single, ["sides"], []), ["sides", 0], "single ZIP without its side")
  rejectsAt(schema, alter(single, ["sides", 0, "shots"], []), ["sides", 0, "shots", 0], "single ZIP without its shot")
  rejectsAt(schema, alter(single, ["sides", 0, "shots", 0, "src"], "/menu.png"), ["sides", 0, "shots", 0, "src"], "absolute shot path")
  rejectsAt(schema, alter(pair, ["sides", 0, "id"], "b"), ["sides", 0, "id"], "first side is b")
  rejectsAt(schema, alter(variants, ["upload"]), ["upload"], "archive option without upload")
  rejectsAt(schema, alter(variants, ["current", "src"], "../menu.png"), ["current", "src"], "current outside archive")
  rejectsAt(schema, alter(variants, ["current"], "current/menu.png"), ["current"], "current as a bare path")
  rejectsAt(schema, alter(variants, ["options", 0, "shot"]), ["options", 0, "bundle"], "picture option without media")
  rejectsAt(schema, alter(variants, ["markers", 0, "optionId"], "absent"), ["markers", 0, "optionId"], "unknown picture option")
  rejectsAt(schema, alter(html, ["upload"]), ["upload"], "HTML options without upload")
  rejectsAt(schema, alter(html, ["options", 1, "bundle"]), ["options", 1, "bundle"], "missing second HTML bundle")
  rejectsAt(schema, alter(video, ["src"]), ["src"], "ZIP video without member path")
  rejectsAt(schema, alter(video, ["src"], "../clip.mp4"), ["src"], "video outside archive")
}))

it.effect("requires complete marker geometry and the media target", () => Effect.sync(() => {
  const annotate = tools.review_annotate.input
  const image = request("review_annotate", "mark only")
  const html = request("review_annotate", "second HTML option only")
  const side = ["markers", 0] as const
  rejectsAt(annotate, alter(image, [...side, "x"], -0.01), [...side, "x"], "negative fraction")
  rejectsAt(annotate, alter(image, [...side, "h"], 1.01), [...side, "h"], "fraction above one")
  rejectsAt(annotate, alter(image, [...side, "w"], Infinity), [...side, "w"], "nonfinite fraction")
  rejectsAt(annotate, alter(image, [...side, "color"], "orange"), [...side, "color"], "unknown color")
  rejectsAt(annotate, alter(image, [...side, "width"], 390.5), [...side, "width"], "fractional width")
  rejectsAt(annotate, alter(html, [...side, "optionId"]), [...side, "optionId"], "HTML option mark without a target")
  rejectsAt(annotate, alter(html, [...side, "optionId"], 42), [...side, "optionId"], "nonstring HTML option")
  rejectsAt(annotate, alter(html, [...side, "y"]), [...side, "y"], "incomplete HTML region")
  rejectsAt(annotate, { review_id: "r-round" }, ["markers"], "annotate without content")
  rejectsAt(annotate, { review_id: "r-round", markers: [] }, ["markers"], "annotate with empty markers only")
}))

it.effect("rejects extra keys, ambiguous screen targets and invalid filters", () => Effect.sync(() => {
  rejectsAt(tools.review_get.input, { session_id: "another-session" }, ["session_id"], "caller session is implicit")
  rejectsAt(tools.review_withdraw.input, { review_id: "r-round", reason: "" }, ["reason"], "empty reason")
  rejectsAt(tools.decisions_search.input, { outcome: "approved" }, ["outcome"], "unknown decision outcome")
  rejectsAt(tools.decisions_search.input, { period: { to: "tomorrow" } }, ["period", "to"], "invalid upper timestamp")
  rejectsAt(tools.decisions_search.input, { period: { from: "2026-03-01" } }, ["period", "from"], "date without time")
}))

it.effect("requires the fields specific to batch and HTML option readbacks", () => Effect.sync(() => {
  const schema = tools.review_get.result
  const batch = samples.cases.review_get.find((entry) => entry.name === "batch disposition")
  const html = samples.cases.review_get.find((entry) => entry.name === "saved HTML variant decision")
  if (batch === undefined || html === undefined) throw new Error("Missing readback fixture")
  rejectsAt(schema, alter(batch.response, ["structuredContent", "frames"]), ["structuredContent", "frames"], "batch without dispositions")
  const target = ["structuredContent", "markers", 0, "optionId"]
  rejectsAt(schema, alter(html.response, target), target, "HTML decision without option")
  rejectsAt(schema, alter(html.response, target, 42), target, "HTML decision with a numeric option")
}))
