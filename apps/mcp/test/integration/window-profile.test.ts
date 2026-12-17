import { createHash } from "node:crypto"
import { lstat, mkdir, readdir, readFile, readlink, symlink, writeFile } from "node:fs/promises"
import { userInfo } from "node:os"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { call, check, message } from "./calls.ts"
import { start, windowCall } from "./runtime.ts"

async function identity(path: string) {
  const { ino, ctimeNs } = await lstat(path, { bigint: true })
  return { ino, ctimeNs }
}

async function openProfile(address: string, folder: string) {
  await windowCall(address, folder, async (rpc) => {
    check(await call(rpc, "desk_open", { screen: "decisions" }), message("Megnyitva."))
  }, true)
  return readFile(join(folder, "profile"), "utf8")
}

it.live.each(["directory", "symlink"])("starts a private profile without adopting the old temporary %s", (kind) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address } = yield* start(folder)
    yield* Effect.promise(async () => {
      const home = join(folder, "home")
      const key = createHash("sha256").update(JSON.stringify([home, address])).digest("hex").slice(0, 20)
      const name = `desk-${key}`
      const old = join(folder, name)
      const target = kind === "symlink" ? join(folder, "target") : old
      await mkdir(target)
      if (kind === "symlink") await symlink(target, old)
      await writeFile(join(target, "Local State"), "old")
      const paths = [target, join(target, "Local State")]
      if (kind === "symlink") paths.push(old)
      const before = await Promise.all(paths.map(identity))
      const profile = await openProfile(address, folder)
      expect(profile).toBe(join(home, ".cache", "review-desk", name))
      const info = await lstat(profile)
      expect(info.isDirectory()).toBe(true)
      expect(info.uid).toBe(userInfo().uid)
      expect(info.mode & 0o7777).toBe(0o700)
      expect(await readdir(profile)).not.toContain("Local State")
      if (kind === "symlink") expect(await readlink(old)).toBe(target)
      expect(await Promise.all(paths.map(identity))).toEqual(before)
      expect(await readdir(target)).toEqual(["Local State"])
      expect(await readFile(join(target, "Local State"), "utf8")).toBe("old")
    })
  })))

it.live("reuses one profile per origin across stdio clients in the same home", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const first = yield* start(folder)
    const second = yield* start(yield* tempFolder)
    yield* Effect.promise(async () => {
      const profile = await openProfile(first.address, folder)
      const info = await lstat(profile)
      expect(await openProfile(first.address, folder)).toBe(profile)
      expect((await lstat(profile)).ino).toBe(info.ino)
      expect(await openProfile(second.address, folder)).not.toBe(profile)
    })
  })))
