import { join, resolve } from "node:path"
import { expect, test, vi } from "vitest"
import { resolveStaticFile } from "./static-files.ts"

const root = resolve("fixture", "dist")
const samePath = async (path: string) => path

test("resolves the index and serves assets by their extension", async () => {
  await expect(resolveStaticFile(root, "/", samePath)).resolves.toEqual({
    path: join(root, "index.html"),
    contentType: "text/html; charset=utf-8",
  })
  await expect(
    resolveStaticFile(root, "/assets/main%20bundle.js?v=1", samePath)
  ).resolves.toEqual({
    path: join(root, "assets", "main bundle.js"),
    contentType: "text/javascript; charset=utf-8",
  })
})

test("rejects encoded traversal before touching an outside file", async () => {
  const canonicalize = vi.fn(samePath)
  await expect(
    resolveStaticFile(root, "/%2e%2e%2fdist-other/index.html", canonicalize)
  ).resolves.toBeUndefined()
  expect(canonicalize).not.toHaveBeenCalled()
})

test("rejects a symbolic link that resolves outside the served folder", async () => {
  await expect(
    resolveStaticFile(root, "/linked.html", async () =>
      resolve(root, "../outside.html")
    )
  ).resolves.toBeUndefined()
})
