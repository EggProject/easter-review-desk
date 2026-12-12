// The package exports do not list its browser build, so the import uses a relative path.
import snapdomSource from "../../node_modules/@zumer/snapdom/dist/snapdom.js?raw"
import { frameMarks } from "@/frame/frame-marks"
import { anchorCore } from "./mark-anchor"
import type { HtmlBundle } from "./types"

export function bundleDocument({ entry, files }: HtmlBundle): string {
  if (!Object.hasOwn(files, entry)) return ""

  return files[entry].replace(
    // SHORTCUT: only these two exact tag spellings are inlined, and a path is a key of files as written; the real desk serves the files and inlines nothing.
    /<link rel="stylesheet" href="([^"]*)"(?: \/)?>|<script src="([^"]*)"><\/script>/g,
    (tag: string, stylesheet: string | undefined, script: string) => {
      const path = stylesheet ?? script
      if (!Object.hasOwn(files, path)) return tag
      const element = stylesheet === undefined ? "script" : "style"
      const closingPrefix =
        stylesheet === undefined ? /<\/(script)/gi : /<\/(style)/gi
      const content = files[path].replace(closingPrefix, "<\\/$1")
      const escaped =
        stylesheet === undefined ? escapeScriptText(content) : content
      return `<${element}>${escaped}</${element}>`
    }
  )
}

export function escapeScriptText(text: string): string {
  // SHORTCUT: the escaped `<!--` means the same only inside a string or a regular expression without the `u` flag; the real desk serves the files and escapes nothing.
  return text.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--")
}

function insertionIndex(document: string): number {
  const prefix = /^(?:\uFEFF)?(?:\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i.exec(
    document
  )
  return prefix ? prefix[0].length : 0
}

export function framedDocument(bundle: HtmlBundle, token: string): string {
  const document = bundleDocument(bundle)
  if (!document) return ""
  const script = `(function() {
    document.currentScript.remove();
    ${snapdomSource}
    const toPng = window.snapdom.toPng;
    delete window.snapdom;
    (${frameMarks.toString()})((${anchorCore.toString()})(), toPng, ${JSON.stringify(token)});
  })();`
  const added = `<script>${escapeScriptText(script)}</script>`
  const index = insertionIndex(document)
  return document.slice(0, index) + added + document.slice(index)
}
