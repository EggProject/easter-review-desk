import { it } from "@effect/vitest"
import { Effect } from "effect"
import { tools } from "../../src/mcp/tools.ts"
import { alter, rejectsAt } from "./payload.ts"
import samples from "./tools.json" with { type: "json" }

const request = (name: keyof typeof tools, fixture: string) => {
  const sample = samples.cases[name].find((item) => item.name === fixture)
  if (sample === undefined) throw new Error(`Missing golden request ${name} ${fixture}`)
  return sample.request
}

it.effect("rejects incomplete correction, ZIP and media branches at their own keys", () => Effect.sync(() => {
  const schema = tools.review_send.input
  const correction = request("review_send", "correction keeps the review ID")
  const single = request("review_send", "one ZIP image of 2000001 bytes")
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
  rejectsAt(schema, alter(variants, ["current"], "../menu.png"), ["current"], "current outside archive")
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
  rejectsAt(tools.desk_open.input, {}, ["review_id"], "no destination")
  rejectsAt(tools.desk_open.input, { review_id: "r-round", screen: "inbox" }, ["screen"], "two destinations")
  rejectsAt(tools.desk_open.input, { screen: "review" }, ["screen"], "unknown screen")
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
