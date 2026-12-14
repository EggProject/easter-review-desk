import { expect, test } from "@playwright/test"

test("records the pinned Chrome environment", ({ browser }) => {
  const image = process.env.REVIEW_DESK_BROWSER_IMAGE
  if (image === undefined) {
    throw new Error("REVIEW_DESK_BROWSER_IMAGE is not set")
  }
  const record = {
    chrome: browser.browserType().executablePath(),
    version: browser.version(),
    platform: `${process.platform}/${process.arch}`,
    image,
  }
  console.log(`chrome-driver environment ${JSON.stringify(record)}`)
  expect(record.chrome).not.toBe("")
})
