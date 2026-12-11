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
      return `<${element}>${content}</${element}>`
    }
  )
}
