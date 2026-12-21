import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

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
  return file
}

// The tag of a build under the test clock (the epoch) and the stub git (commit abc1234, clean checkout).
export const testTag = "19700101-abc1234"

// An archive of the two images of the default names, as the stub docker save leaves it.
export const imageArchive = (images: readonly string[], platform: string) =>
  writeArchive(join(mkdtempSync(join(tmpdir(), "nas-archive-")), "images.tar"), images.map((tag) => ({ tag, platform })))
