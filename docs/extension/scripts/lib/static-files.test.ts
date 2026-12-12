import { readFile, realpath } from "node:fs/promises"
import { join, resolve } from "node:path"
import { expect, test, vi } from "vitest"
import { resolveStaticFile, staticServer } from "./static-files.ts"

vi.mock("node:fs/promises", () => ({ readFile: vi.fn(), realpath: vi.fn() }))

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

test("rejects a malformed percent escape without throwing", async () => {
  await expect(
    resolveStaticFile(root, "/%E0%A4%A", samePath)
  ).resolves.toBeUndefined()
})

test("rejects a NUL byte without throwing", async () => {
  const canonicalize = vi.fn(samePath)
  canonicalize.mockRejectedValueOnce(new TypeError("Path contains a NUL byte"))
  await expect(
    resolveStaticFile(root, "/a%00b", canonicalize)
  ).resolves.toBeUndefined()
})

test("rejects encoded backslashes without throwing", async () => {
  const canonicalize = vi.fn(samePath)
  canonicalize.mockRejectedValueOnce(new Error("File does not exist"))
  await expect(
    resolveStaticFile(root, "/..%5c..%5coutside.txt", canonicalize)
  ).resolves.toBeUndefined()
})

test("rejects an absolute-form request URL without throwing", async () => {
  await expect(
    resolveStaticFile(root, "http://127.0.0.1/index.html", samePath)
  ).resolves.toBeUndefined()
})

test("resolves a directory inside the static root", async () => {
  await expect(resolveStaticFile(root, "/assets", samePath)).resolves.toEqual({
    path: join(root, "assets"),
    contentType: "application/octet-stream",
  })
})

test("serves a 404 for a directory inside the static root", async () => {
  const path = join(root, "assets")
  vi.mocked(realpath).mockResolvedValueOnce(path)
  vi.mocked(readFile).mockRejectedValueOnce(
    Object.assign(new Error("Path is a directory"), { code: "EISDIR" })
  )
  const { promise, resolve: finish } = Promise.withResolvers<void>()
  const response = { writeHead: vi.fn().mockReturnThis(), end: vi.fn(finish) }
  staticServer(root).emit("request", { url: "/assets" }, response)
  await promise
  expect(realpath).toHaveBeenCalledExactlyOnceWith(path)
  expect(readFile).toHaveBeenCalledExactlyOnceWith(path)
  expect(response.writeHead).toHaveBeenCalledExactlyOnceWith(404)
  expect(response.end).toHaveBeenCalledExactlyOnceWith()
})
