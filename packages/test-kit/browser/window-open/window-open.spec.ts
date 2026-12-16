import { execFile, execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { expect } from "@playwright/test"
import { uploadReview } from "../app-routes/api.ts"
import { textItem } from "../app-routes/fixtures.ts"
import { deskTest } from "../app-routes/harness.ts"
import { expectCleanViewer } from "../app-routes/reads.ts"
import { extension } from "../chrome-app-launch/browser.ts"
import { chromeWrapper, withProfile } from "../desk-open/profile.ts"

const test = deskTest()
const open = fileURLToPath(new URL("../../../../apps/mcp/test/window/control/open-if-absent.ts", import.meta.url))
const extensionRoot = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const run = promisify(execFile)

test.beforeAll(() => {
  execFileSync("bun", ["run", "build"], { cwd: extensionRoot, stdio: "inherit" })
})

test("opens one requested review in headed Chrome and preserves its route and the foreground window", async ({
  deskUrl, page: foreground,
}) => {
  expect(process.env.DISPLAY).toBeTruthy()
  const reviews = await Promise.all(["A rendezés változása", "A kereső változása"].map(async (title) => {
    const item = textItem({ title, question: "Elfogadod a változást?" })
    const { reviewId } = await uploadReview(deskUrl, item.meta, item.files)
    return { title, address: `${deskUrl}/?review=${reviewId}` }
  }))

  await withProfile(async (profile, connect) => {
    const executable = await chromeWrapper(profile)
    const call = async (address: string) => {
      const { stdout, stderr } = await run("bun", [open, JSON.stringify({
        address, profile, extensionPath: extension, executable,
      })])
      expect(stderr).toBe("")
      return stdout
    }

    const replies = await Promise.all(reviews.map(({ address }) => call(address)))
    expect(replies.toSorted()).toEqual(['"already-open"\n', '"opened"\n'])
    const opened = reviews[replies.indexOf('"opened"\n')]
    const later = reviews[replies.indexOf('"already-open"\n')]
    if (!opened || !later) throw new Error("Missing review targets")

    const browser = await connect()
    const pages = () => browser.contexts().flatMap((context) => context.pages())
    expect(pages()).toHaveLength(1)
    const [page] = pages()
    if (!page) throw new Error("Missing Review Desk window")
    await expect(page).toHaveURL(opened.address)
    await expectCleanViewer(page, opened.title)

    for (const window of [page, foreground]) {
      const session = await window.context().newCDPSession(window)
      await session.send("Emulation.setFocusEmulationEnabled", { enabled: false })
    }
    await foreground.bringToFront()
    await expect.poll(() => foreground.evaluate(() => document.hasFocus())).toBe(true)
    await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false)

    expect(await call(later.address)).toBe('"already-open"\n')
    expect(await foreground.evaluate(() => document.hasFocus())).toBe(true)
    expect(await page.evaluate(() => document.hasFocus())).toBe(false)
    expect(pages()).toEqual([page])
    await expect(page).toHaveURL(opened.address)
    await expectCleanViewer(page, opened.title)
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
  })
})
