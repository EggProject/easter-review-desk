import { readdir, readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { decodeLiveEvent } from "./snapshot-stream"

it("ships the web app without the fixture data or arrival control", async () => {
  const dist = new URL("../../dist/", import.meta.url)
  const fixture = new URL("../../../../packages/test-kit/fixtures/prototype/snapshot.json", import.meta.url)
  const snapshot = await readFile(fixture, "utf8")
  const event = decodeLiveEvent(`{"kind":"snapshot","state":${snapshot}}`)
  if (event.kind !== "snapshot") throw new Error("Expected a snapshot")
  const files = await readdir(dist, { recursive: true })
  expect(files).toContain("index.html")
  const scripts = files.filter((name) => name.endsWith(".js"))
  expect(scripts.length).toBeGreaterThan(0)
  const forbidden = [
    ["sample", "data"].join("-"),
    ["Új tétel", "érkezése"].join(" "),
    ...event.state.reviews.map(({ title }) => title),
    ...event.state.issues.map(({ key }) => key),
  ]
  for (const name of files.filter((path) => /\.(?:html|css|js|json|map)$/u.test(path))) {
    const contents = await readFile(new URL(name, dist), "utf8")
    for (const value of forbidden) {
      expect(contents.includes(value), `${name} contains ${value}`).toBe(false)
    }
    for (const { id } of event.state.reviews) {
      for (const quote of ['"', "'", "`"]) {
        expect(contents.includes(`${quote}${id}${quote}`), `${name} contains ${id}`).toBe(false)
      }
    }
  }
})
