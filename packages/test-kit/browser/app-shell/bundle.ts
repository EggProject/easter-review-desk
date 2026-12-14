import { execFileSync } from "node:child_process"
import { readdir, readFile } from "node:fs/promises"
import { join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type APIRequestContext } from "@playwright/test"
import { isRecord } from "./golden.ts"

const webFolder = new URL("../../../../apps/web/", import.meta.url)
const distFolder = new URL("dist/", webFolder)
const snapshotFile = new URL("../../fixtures/prototype/snapshot.json", import.meta.url)

function isFixtureReview(value: unknown): value is { id: string; status: string; title: string } {
  return isRecord(value) && typeof value.id === "string" &&
    typeof value.status === "string" && typeof value.title === "string"
}

function isFixtureIssue(value: unknown): value is { key: string } {
  return isRecord(value) && typeof value.key === "string"
}

export async function readFixture() {
  const snapshot: unknown = JSON.parse(await readFile(snapshotFile, "utf8"))
  if (!isRecord(snapshot) || !Array.isArray(snapshot.reviews) || !snapshot.reviews.every(isFixtureReview) ||
      !Array.isArray(snapshot.issues) || !snapshot.issues.every(isFixtureIssue)) {
    throw new Error("the fixture snapshot has malformed reviews or issues")
  }
  return {
    waitingIds: snapshot.reviews.filter((review) => review.status === "waiting-user").map(({ id }) => id),
    forbidden: [
      "sample-data",
      "Új tétel érkezése",
      ...snapshot.reviews.map(({ title }) => title),
      ...snapshot.issues.map(({ key }) => key),
      ...snapshot.reviews.flatMap(({ id }) => ['"', "'", "`"].map((quote) => `${quote}${id}${quote}`)),
    ],
  }
}

export function buildWeb(): void {
  execFileSync("bun", ["run", "build"], { cwd: webFolder, stdio: "inherit" })
}

export async function expectCleanBundle(request: APIRequestContext, origin: string, forbidden: string[]): Promise<void> {
  const files = await readdir(distFolder, { recursive: true, withFileTypes: true })
  const paths = files.filter((entry) => entry.isFile()).map((entry) =>
    relative(fileURLToPath(distFolder), join(entry.parentPath, entry.name)).split(sep).map(encodeURIComponent).join("/")
  )
  expect(paths).toContain("index.html")
  expect(paths.some((name) => name.endsWith(".js"))).toBe(true)
  for (const name of paths.filter((path) => /\.(?:html|css|js|json|map)$/u.test(path))) {
    const response = await request.get(new URL(name === "index.html" ? "/" : name, origin).href)
    await expect(response, `served bundle file ${name}`).toBeOK()
    const contents = await response.text()
    if (name === "index.html") {
      const scripts = [...contents.matchAll(/src="([^"]+\.js)"/g)]
        .map((match) => match[1])
        .filter((script): script is string => script !== undefined)
      expect(scripts.length).toBeGreaterThan(0)
      for (const script of scripts) {
        const url = new URL(script, origin)
        expect(url.origin).toBe(origin)
        expect(paths).toContain(url.pathname.slice(1))
      }
    }
    for (const value of forbidden) {
      expect(contents.includes(value), `the served bundle file ${name} contains ${value}`).toBe(false)
    }
  }
}
