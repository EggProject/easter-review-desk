import { stat } from "node:fs/promises"
import { basename, dirname } from "node:path"
import { mediaRoutes } from "@easter-review-desk-mcp/contract/http/media/group"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { withMarkPictures } from "../../../src/media/download/mark-pictures.ts"

vi.mock(import("../../../src/config.ts"), async (original) => {
  const { config, decodeConfig } = await original()
  return { decodeConfig, config: decodeConfig({ ...config, picturePrefix: "private_", pictureExtension: ".PNG" }) }
})

it.live("uses the configured local name and cleans the directory on a downstream failure", () =>
  Effect.promise(async () => {
    let directory = ""
    await expect(withMarkPictures(() => Promise.resolve(new Response("bytes")), async (download) => {
      const { path } = await download(mediaRoutes.read.replace(":key", encodeURIComponent("sub/1.png")))
      directory = dirname(path)
      expect(basename(directory)).toMatch(/^private_.+$/)
      expect(basename(path)).toBe("sub%2F1.PNG")
      expect((await stat(path)).mode & 0o777).toBe(0o600)
      throw new Error("downstream failure")
    })).rejects.toThrow("downstream failure")
    await expect(stat(directory)).rejects.toMatchObject({ code: "ENOENT" })
  }))
