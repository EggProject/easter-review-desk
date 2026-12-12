import { expect, test } from "vitest"
import { chromeArguments } from "./chrome.ts"

test("passes Chrome flags and keeps the profile path in one argument", () => {
  expect(chromeArguments("/tmp/profile with spaces")).toEqual([
    "--user-data-dir=/tmp/profile with spaces",
    "--remote-debugging-pipe",
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ])
})
