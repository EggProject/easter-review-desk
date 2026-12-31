import { spawn } from "node:child_process"
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { installation } from "@easter-review-desk/browser-harness/browser/extension-install/settings"

const product = fileURLToPath(new URL("../../../../apps/extension/", import.meta.url))

interface Run {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
  readonly leftovers: ReadonlyArray<string>
}

// Runs the install check with a private temporary folder, so what it leaves behind can be listed.
async function runCheck(env: Readonly<Record<string, string>>): Promise<Run> {
  const scratch = await mkdtemp(join(tmpdir(), "review-desk-install-test-"))
  try {
    const child = spawn("bun", ["run", "extension:install-check"], {
      cwd: product,
      env: { ...process.env, ...env, TMPDIR: scratch },
      stdio: ["ignore", "pipe", "pipe"],
    })
    let stdout = ""
    let stderr = ""
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk })
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
    const code = await new Promise<number | null>((done) => { child.once("close", done) })
    return { code, stdout, stderr, leftovers: (await readdir(scratch)).filter((name) => name.startsWith(installation.profile.prefix)) }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

async function buildFolder(manifest: object) {
  const folder = await mkdtemp(join(tmpdir(), "review-desk-install-build-"))
  await writeFile(join(folder, "manifest.json"), JSON.stringify(manifest))
  return folder
}

const unusedChrome = "/nonexistent/Google Chrome for Testing"

it("stops on a missing build folder before Chrome starts and leaves the profile state as it was", async () => {
  const missing = join(tmpdir(), "review-desk-install-missing-build")
  const run = await runCheck({ REVIEW_DESK_EXTENSION_BUILD: missing, REVIEW_DESK_CHROME_FOR_TESTING: unusedChrome })
  expect(run.code).toBe(1)
  expect(run.stderr).toContain(`install-check failed: the extension build is missing: ${join(missing, "manifest.json")} cannot be read`)
  expect(run.stderr).not.toContain("cannot start Chrome")
  expect(run.stdout).toContain("before: developer mode off, extensions []")
  expect(run.stdout).toContain("after the failed build check: developer mode off, extensions []")
  expect(run.stdout).toContain("profile state is identical before and after the failed build check")
  expect(run.leftovers).toEqual([])
})

it("refuses a build that is not a Manifest V3 extension", async () => {
  const folder = await buildFolder({ manifest_version: 2, name: "Old", version: "1.0.0" })
  try {
    const run = await runCheck({ REVIEW_DESK_EXTENSION_BUILD: folder, REVIEW_DESK_CHROME_FOR_TESTING: unusedChrome })
    expect(run.code).toBe(1)
    expect(run.stderr).toContain(`install-check failed: the build folder ${folder} does not hold a Manifest V3 extension`)
    expect(run.stderr).not.toContain("cannot start Chrome")
    expect(run.leftovers).toEqual([])
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})

it("names the missing Chrome binary after a valid build and still removes the profile", async () => {
  const manifest = { manifest_version: 3, name: "Fixture", version: "7.8.9" }
  const folder = await buildFolder(manifest)
  try {
    const run = await runCheck({ REVIEW_DESK_EXTENSION_BUILD: folder, REVIEW_DESK_CHROME_FOR_TESTING: unusedChrome })
    expect(run.code).toBe(1)
    expect(run.stdout).toContain(`${manifest.name} ${manifest.version}, Manifest V3`)
    expect(run.stdout).toMatch(/fixture origins: app http:\/\/127\.0\.0\.1:\d+, content http:\/\/127\.0\.0\.1:\d+, unrelated http:\/\/127\.0\.0\.1:\d+/)
    expect(run.stderr).toContain(`install-check failed: cannot start Chrome for Testing at ${unusedChrome}`)
    expect(run.leftovers).toEqual([])
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
