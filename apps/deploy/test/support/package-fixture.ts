import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { config } from "../../src/settings.ts"

// A docker save style archive: manifest.json and one config blob per image, made with the local tar.
export function writeArchive(file: string, images: readonly { readonly tag: string; readonly platform: string }[]) {
  const folder = mkdtempSync(join(tmpdir(), "image-archive-"))
  mkdirSync(join(folder, "blobs/sha256"), { recursive: true })
  const manifest = images.map(({ tag, platform }, index) => {
    const [os, architecture] = platform.split("/")
    const name = `blobs/sha256/${String(index).padStart(64, "0")}`
    writeFileSync(join(folder, name), JSON.stringify({ architecture, os, config: {} }))
    return { Config: name, RepoTags: [tag], Layers: [] }
  })
  writeFileSync(join(folder, "manifest.json"), JSON.stringify(manifest))
  execFileSync("tar", ["-cf", file, "-C", folder, "manifest.json", "blobs"])
}

export const secretValues = { restic: "fixture-restic-password-0123456789", tailscale: "tskey-auth-fixture-0123456789" }

// A package folder as the packager leaves it after a build: archive, tag and the two secret files.
export function writePackage(tag: string, images: readonly string[], platform: string, folder = mkdtempSync(join(tmpdir(), "nas-package-"))) {
  writeArchive(join(folder, config.output.images), images.map((image) => ({ tag: image, platform })))
  writeFileSync(join(folder, config.output.tag), `${tag}\n`)
  writeFileSync(join(folder, config.output.resticEnv), `RESTIC_PASSWORD=${secretValues.restic}\n`, { mode: config.output.secretMode })
  writeFileSync(join(folder, config.output.tailscaleEnv), `TS_AUTHKEY=${secretValues.tailscale}\n`, { mode: config.output.secretMode })
  return folder
}
