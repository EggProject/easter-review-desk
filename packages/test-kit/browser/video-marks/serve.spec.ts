import { execFileSync, spawn } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url))

test("a setup failure awaits the mark service shutdown before removing the fixture tree", async () => {
  const base = await mkdtemp(join(tmpdir(), "video-marks-serve-test-"))
  const copy = join(base, "copy")
  const fixtureTmp = join(base, "tmp")
  const log = join(base, "log")
  const bin = join(base, "bin")
  mkdirSync(join(copy, "packages/test-kit/browser/video-marks"), { recursive: true })
  mkdirSync(join(copy, "packages/test-kit/src/browser"), { recursive: true })
  mkdirSync(fixtureTmp, { recursive: true })
  mkdirSync(log, { recursive: true })
  mkdirSync(bin, { recursive: true })
  for (const file of ["serve.ts", "fixture-source.ts"]) {
    copyFileSync(
      join(repositoryRoot, "packages/test-kit/browser/video-marks", file),
      join(copy, "packages/test-kit/browser/video-marks", file)
    )
  }
  copyFileSync(
    join(repositoryRoot, "packages/test-kit/src/browser/service.ts"),
    join(copy, "packages/test-kit/src/browser/service.ts")
  )
  symlinkSync(join(repositoryRoot, "apps"), join(copy, "apps"))

  const fakeBun = join(bin, "bun")
  writeFileSync(
    fakeBun,
    `#!/bin/sh
: > "$FAKE_BUN_LOG/started"
printf '{"url":"http://127.0.0.1:1"}\\n'
trap 'echo signaled > "$FAKE_BUN_LOG/signaled"; while [ ! -f "$FAKE_BUN_LOG/release" ]; do sleep 0.02; done; exit 0' TERM
while true; do sleep 0.05; done
`
  )
  chmodSync(fakeBun, 0o755)

  const realBun = execFileSync("sh", ["-c", "command -v bun"], {
    encoding: "utf8",
  }).trim()
  const tempFixtureFolders = () =>
    readdirSync(fixtureTmp).filter((name) =>
      name.startsWith("video-marks-fixture-")
    )
  const parent = spawn(
    realBun,
    [join(copy, "packages/test-kit/browser/video-marks/serve.ts")],
    {
      cwd: copy,
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        FAKE_BUN_LOG: log,
        TMPDIR: fixtureTmp,
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  )
  const exited = new Promise<number | null>((resolve) => {
    parent.once("exit", (code) => {
      resolve(code)
    })
  })
  try {
    await expect
      .poll(() => existsSync(join(log, "signaled")), { timeout: 20000 })
      .toBe(true)
    expect(tempFixtureFolders()).toHaveLength(1)
    expect(parent.exitCode).toBeNull()

    writeFileSync(join(log, "release"), "")
    const code = await exited
    expect(code).not.toBe(0)
    await expect.poll(() => tempFixtureFolders()).toHaveLength(0)
  } finally {
    if (!existsSync(join(log, "release"))) {
      writeFileSync(join(log, "release"), "")
    }
    if (parent.exitCode === null) {
      parent.kill("SIGKILL")
    }
    rmSync(base, { recursive: true, force: true })
  }
})
