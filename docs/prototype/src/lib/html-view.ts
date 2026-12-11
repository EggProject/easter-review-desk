import type { HtmlBundle } from "./types"

export function bundleDocument({ entry, files }: HtmlBundle): string {
  if (!Object.hasOwn(files, entry)) return ""

  return files[entry].replace(
    /<link rel="stylesheet" href="([^"]*)"(?: \/)?>|<script src="([^"]*)"><\/script>/g,
    (tag: string, stylesheet: string | undefined, script: string) => {
      const path = stylesheet ?? script
      if (!Object.hasOwn(files, path)) return tag
      const element = stylesheet === undefined ? "script" : "style"
      return `<${element}>${files[path]}</${element}>`
    }
  )
}
