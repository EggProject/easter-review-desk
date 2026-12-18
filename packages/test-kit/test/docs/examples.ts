import { execFileSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"

export const meta = {
  sessionId: "webshop", title: "Kosár összesítése", question: "Egyértelmű a fizetendő összeg?",
  issueKey: "SHOP-101", page: "Kosár", tags: ["mobil"], kind: "html",
  html: { flavor: "mockup", widths: [390, 1280], states: [{ label: "Kosár", folder: "old", entry: "main.html" }] },
} satisfies UploadMeta

export const member = "old/main.html"
export const html = `<!doctype html>
<html lang="hu">
<meta charset="utf-8">
<title>Kosár</title>
<style>
body { background:#f5f4ef; font:18px system-ui; color:#183e35; margin:5% }
main { margin:auto; max-width:32rem; background:white; padding:8%; border-radius:20px }
p { display:flex; justify-content:space-between; padding:16px 0; border-bottom:1px solid #ddd }
button { font:inherit; background:#185442; color:white; padding:16px; width:100%; border:0; border-radius:10px }
</style>
<main>
KERTMARKET
<h1>Kosár</h1>
<p>Rozmaring <b>1 490 Ft</b></p>
<p>Levendula <b>2 490 Ft</b></p>
<p>Szállítás <b>990 Ft</b></p>
<h2>Összesen 4 970 Ft</h2>
<button>Fizetés</button>
</main>
</html>
`

export async function multipart(folder: string) {
  await mkdir(join(folder, "old"))
  await writeFile(join(folder, member), html)
  const zip = execFileSync("zip", ["-q", "-", member], { cwd: folder })
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  body.set("file", new Blob([new Uint8Array(zip)], { type: "application/zip" }), "page.zip")
  return body
}
