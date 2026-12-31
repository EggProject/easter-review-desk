import { isDecisionLine } from "./guards.ts"
import { isUrlLine } from "@easter-review-desk/browser-harness/guards"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { screenshotAnimations } from "../../playwright.config.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { evidenceUrl, suite } from "./config.ts"
// The vitest run of this package filters paths by substring and this folder's name carries "ci",
// so the upper-case extension keeps the browser suite out of it. Playwright collects it either way.
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Locator, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { startService, type StartedService } from "@easter-review-desk/browser-harness/browser-harness"
import { capture } from "../app-routes/reads.ts"
import {
  AGENT_COMMENT,
  ROUND_NOTE,
  SECOND_ROUND_SUMMARY,
  itemNamed,
} from "./fixture-data.ts"

const evidenceFolder = fileURLToPath(
  evidenceUrl(suite.panelEvidence)
)

const userComment = "Miért került lejjebb a gomb?"

function readField(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null)
    throw new Error(`not an object while reading ${name}`)
  const entry = Object.entries(value).find(([key]) => key === name)
  if (entry === undefined) throw new Error(`missing field: ${name}`)
  return entry[1]
}

function readString(value: unknown, name: string): string {
  const field = readField(value, name)
  if (typeof field !== "string") throw new Error(`field is not a string: ${name}`)
  return field
}

function readArray(value: unknown, name: string): ReadonlyArray<unknown> {
  const field = readField(value, name)
  if (!Array.isArray(field)) throw new Error(`field is not an array: ${name}`)
  return field
}

function readOptionalString(value: unknown, name: string): string | undefined {
  if (typeof value !== "object" || value === null)
    throw new Error(`not an object while reading ${name}`)
  const entry = Object.entries(value).find(([key]) => key === name)
  if (entry === undefined) return undefined
  if (typeof entry[1] !== "string") throw new Error(`field is not a string: ${name}`)
  return entry[1]
}

let intake: StartedService | undefined
let fixture: StartedService | undefined
let baseUrl = ""
let reviews: Readonly<Record<string, string>> = {}

function id(name: string): string {
  const value = reviews[name]
  if (value === undefined) throw new Error(`no fixture item: ${name}`)
  return value
}

test.beforeAll(async () => {
  intake = await startService("apps/server/test/reviews/intake/browser.ts")
  if (!isUrlLine(intake.line))
    throw new Error(`unexpected serve line: ${JSON.stringify(intake.line)}`)
  process.env["REVIEW_DESK_INTAKE_URL"] = intake.line.url
  fixture = await startService("packages/test-kit/browser/decision-panel/serve.ts")
  if (!isDecisionLine(fixture.line))
    throw new Error(`unexpected serve line: ${JSON.stringify(fixture.line)}`)
  baseUrl = fixture.line.url
  reviews = fixture.line.reviews
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await fixture?.stop()
  await intake?.stop()
})

async function open(page: Page, name: string, set: string): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: shared.rendering.colorScheme })
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await page.goto(`${baseUrl}/?review=${encodeURIComponent(id(name))}&set=${encodeURIComponent(set)}`)
  await page.waitForSelector(
    `[data-testid="fixture-screen"][data-review-id="${id(name)}"]`
  )
}

async function storedState(name: string): Promise<unknown> {
  const response = await fetch(
    `${baseUrl}/fixture/state/${encodeURIComponent(id(name))}`
  )
  if (!response.ok)
    throw new Error(`the server did not read ${name}: ${String(response.status)}`)
  const body: unknown = await response.json()
  return body
}

async function attempt(button: Locator): Promise<void> {
  // A disabled button refuses the press, and the refused write leaves the item as it was.
  await button.dispatchEvent("click")
}

function noteField(page: Page): Locator {
  return page.getByLabel("Megjegyzés vagy kért változtatás")
}

function acceptButton(page: Page): Locator {
  return page.getByRole("button", { name: "Elfogadom", exact: true })
}

function changesButton(page: Page): Locator {
  return page.getByRole("button", { name: "Elfogadom változtatással" })
}

function rejectButton(page: Page): Locator {
  return page.getByRole("button", { name: "Egyik sem jó" })
}

test("shows the four tabs, the options with the recommended badge and the note field of the decision panel", async ({ page }) => {
  await open(page, "r-price", "controls")

  await expect(page.getByRole("tab", { name: "Döntés" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Megjegyzések (0)" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Körök (1)" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Adatok" })).toBeVisible()

  await expect(page.getByText("Lehetőségek")).toBeVisible()
  const radios = page.getByRole("radio")
  await expect(radios).toHaveCount(2)
  const lower = page.getByRole("radio", { name: /Alsó gomb/ })
  const upper = page.getByRole("radio", { name: /Felső gomb/ })
  await expect(lower).not.toBeChecked()
  await expect(upper).not.toBeChecked()
  await expect(page.getByText("Javasolt", { exact: true })).toBeVisible()
  await expect(noteField(page)).toBeVisible()

  await upper.click()
  await expect(upper).toBeChecked()
  await expect(lower).not.toBeChecked()
  await expect(acceptButton(page)).toBeEnabled()

  await page.screenshot({ path: join(evidenceFolder, "decision-controls.png") })
})

test("disables the accept button without a choice and the note buttons with a blank note", async ({ page }) => {
  await open(page, "r-price", "controls")

  await expect(acceptButton(page)).toBeDisabled()
  await expect(changesButton(page)).toBeDisabled()
  await expect(rejectButton(page)).toBeDisabled()
  await attempt(acceptButton(page))
  await attempt(changesButton(page))
  await attempt(rejectButton(page))
  await noteField(page).fill("   ")
  await expect(changesButton(page)).toBeDisabled()
  await noteField(page).fill("")

  await page.getByRole("radio", { name: /Felső gomb/ }).click()
  await expect(acceptButton(page)).toBeEnabled()
  await expect(changesButton(page)).toBeDisabled()
  await expect(rejectButton(page)).toBeDisabled()

  await noteField(page).fill("   ")
  await expect(acceptButton(page)).toBeEnabled()
  await expect(changesButton(page)).toBeDisabled()
  await expect(rejectButton(page)).toBeDisabled()
  await attempt(changesButton(page))
  await attempt(rejectButton(page))

  await noteField(page).fill("A felső gomb jó, de a kártya alja lecsúszik.")
  await expect(changesButton(page)).toBeEnabled()
  await expect(rejectButton(page)).toBeEnabled()
  await noteField(page).fill("")
  await expect(changesButton(page)).toBeDisabled()
  await expect(rejectButton(page)).toBeDisabled()

  const state = await storedState("r-price")
  expect(readArray(state, "decisions")).toHaveLength(0)
  expect(readString(state, "status")).toBe("waiting-user")
})

test("names the missing choice and the missing note as two separate hints and refuses both writes", async ({ page }) => {
  await open(page, "r-price", "controls")
  const missingChoice = page.getByText("Az elfogadáshoz válassz egy lehetőséget.", { exact: true })
  const missingNote = page.getByText("A változtatáshoz vagy az elutasításhoz írj megjegyzést.", { exact: true })

  // The note is filled, so the choice is the only thing a plain acceptance misses.
  await noteField(page).fill("A kártya alja lecsúszik.")
  await expect(missingChoice).toBeVisible()
  await expect(missingNote).toHaveCount(0)
  await expect(acceptButton(page)).toBeDisabled()
  await expect(changesButton(page)).toBeEnabled()
  await expect(rejectButton(page)).toBeEnabled()
  await attempt(acceptButton(page))

  // The choice is made, so the empty note is the only thing a change and a rejection miss.
  await page.getByRole("radio", { name: /Felső gomb/ }).click()
  await noteField(page).fill("")
  await expect(missingChoice).toHaveCount(0)
  await expect(missingNote).toBeVisible()
  await expect(changesButton(page)).toBeDisabled()
  await expect(rejectButton(page)).toBeDisabled()
  await attempt(changesButton(page))
  await attempt(rejectButton(page))

  const state = await storedState("r-price")
  expect(readArray(state, "decisions")).toHaveLength(0)
  expect(readString(state, "status")).toBe("waiting-user")
})

test("records an acceptance with the chosen option and opens the next waiting item", async ({ page }) => {
  await open(page, "r-change", "accept")
  await page.getByRole("radio", { name: /Mentés gomb/ }).click()
  await acceptButton(page).click()

  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", id("r-change-next"))
  const state = await storedState("r-change")
  expect(readString(state, "status")).toBe("decided")
  const decisions = readArray(state, "decisions")
  expect(decisions).toHaveLength(1)
  const [decision] = decisions
  if (decision === undefined) throw new Error("no decision was stored")
  expect(readString(decision, "outcome")).toBe("accepted")
  expect(readString(decision, "reviewId")).toBe(id("r-change"))
  expect(readString(decision, "note")).toBe("")
  expect(readOptionalString(decision, "optionId")).toBe("save")
  expect(readString(decision, "optionLabel")).toBe("Mentés gomb")

  // The decided item left the local waiting list, so the next decision moves on instead of
  // reopening it.
  await acceptButton(page).click()
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
  const inbox = page.getByTestId("fixture-inbox")
  await expect(inbox.getByRole("button", { name: "Mentés gomb a terméklistán" })).toHaveCount(0)
  await expect(inbox.getByRole("button", { name: "Kosár összegzése" })).toHaveCount(0)
  const second = await storedState("r-change-next")
  expect(readString(second, "status")).toBe("decided")
  expect(readArray(second, "decisions")).toHaveLength(1)
})

test("records an acceptance with changes, its note and its option, then opens the next waiting item", async ({ page }) => {
  await open(page, "r-modify", "changes")
  await page.getByRole("radio", { name: /Külön sorban/ }).click()
  await noteField(page).fill("  A jelvény kerüljön a cím alá, kisebb betűvel.  ")
  await changesButton(page).click()

  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", id("r-modify-next"))
  const state = await storedState("r-modify")
  expect(readString(state, "status")).toBe("waiting-agent")
  const decisions = readArray(state, "decisions")
  expect(decisions).toHaveLength(1)
  const [decision] = decisions
  if (decision === undefined) throw new Error("no decision was stored")
  expect(readString(decision, "outcome")).toBe("accepted-with-changes")
  expect(readString(decision, "reviewId")).toBe(id("r-modify"))
  expect(readString(decision, "note")).toBe("A jelvény kerüljön a cím alá, kisebb betűvel.")
  expect(readOptionalString(decision, "optionId")).toBe("row")
})

test("records an acceptance with changes from the note alone, without a chosen option", async ({ page }) => {
  await open(page, "r-modify-unselected", "changesUnselected")
  await noteField(page).fill("Az ár legyen nagyobb.")
  await changesButton(page).click()

  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
  const state = await storedState("r-modify-unselected")
  expect(readString(state, "status")).toBe("waiting-agent")
  const decisions = readArray(state, "decisions")
  expect(decisions).toHaveLength(1)
  const [decision] = decisions
  expect(readString(decision, "outcome")).toBe("accepted-with-changes")
  expect(readString(decision, "note")).toBe("Az ár legyen nagyobb.")
  expect(readOptionalString(decision, "optionId")).toBeUndefined()
})

test("records a rejection with its note and without the chosen option, then opens the next waiting item", async ({ page }) => {
  await open(page, "r-reject", "reject")
  await page.getByRole("radio", { name: /Keskeny kártya/ }).click()
  await noteField(page).fill("Egyik változat sem illik a listához.")
  await rejectButton(page).click()

  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", id("r-reject-next"))
  const state = await storedState("r-reject")
  expect(readString(state, "status")).toBe("waiting-agent")
  const decisions = readArray(state, "decisions")
  expect(decisions).toHaveLength(1)
  const [decision] = decisions
  if (decision === undefined) throw new Error("no decision was stored")
  expect(readString(decision, "outcome")).toBe("rejected")
  expect(readString(decision, "reviewId")).toBe(id("r-reject"))
  expect(readString(decision, "note")).toBe("Egyik változat sem illik a listához.")
  expect(readOptionalString(decision, "optionId")).toBeUndefined()
})

test("records an acceptance without options, notes or a choice, and opens the waiting list", async ({ page }) => {
  await open(page, "r-plain", "plain")
  await expect(acceptButton(page)).toBeEnabled()
  await expect(noteField(page)).toHaveValue("")
  await acceptButton(page).click()

  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
  await expect(page.getByTestId("fixture-inbox")).toBeVisible()
  const state = await storedState("r-plain")
  expect(readString(state, "status")).toBe("decided")
  const decisions = readArray(state, "decisions")
  expect(decisions).toHaveLength(1)
  const [decision] = decisions
  if (decision === undefined) throw new Error("no decision was stored")
  expect(readString(decision, "outcome")).toBe("accepted")
  expect(readString(decision, "note")).toBe("")
  expect(readOptionalString(decision, "optionId")).toBeUndefined()
})

test("sends a whole-item comment, keeps the focus, and marks the agent with a robot icon and the info bubble", async ({ page }) => {
  await open(page, "r-comment", "comments")
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()

  const agentRow = page.locator('[data-slot="item"]').filter({ hasText: AGENT_COMMENT })
  await expect(agentRow.locator("svg.lucide-bot")).toHaveCount(1)

  const field = page.getByLabel("Új megjegyzés az egész tételhez")
  const send = page.getByRole("button", { name: "Küldés", exact: true })
  await expect(send).toBeDisabled()
  await field.fill("   ")
  await expect(send).toBeDisabled()
  await field.fill(`  ${userComment}  `)
  await expect(send).toBeEnabled()

  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/comments")
  )
  await send.click()
  const answer = await posted
  expect(answer.ok()).toBe(true)
  const comment: unknown = await answer.json()
  expect(readString(comment, "author")).toBe("user")
  expect(readString(comment, "text")).toBe(userComment)

  await expect(page.getByText(userComment, { exact: true })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Megjegyzések (2)" })).toBeVisible()
  await expect(field).toHaveValue("")
  await expect(field).toBeFocused()
  const state = await storedState("r-comment")
  expect(readString(state, "status")).toBe("waiting-user")

  const info = page.getByRole("button", { name: "Mihez tartozik ez a megjegyzés?" })
  await info.hover()
  await expect(
    page.getByText("Az egész tételhez tartozik, nem egy képhez vagy jelöléshez. Egy részlethez rajzolj jelölést.")
  ).toBeVisible()
  await page.screenshot({ path: join(evidenceFolder, "comments-info.png") })
})

test("guards an unsent comment when a successful decision changes the screen", async ({ page }) => {
  await open(page, "r-guard", "guard")
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  await page.getByLabel("Új megjegyzés az egész tételhez").fill("Félkész hozzászólás")

  await page.getByRole("tab", { name: "Döntés" }).click()
  await acceptButton(page).click()

  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText("Eldobod a félkész megjegyzést?")).toBeVisible()
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", id("r-guard"))
  const state = await storedState("r-guard")
  expect(readString(state, "status")).toBe("decided")
  expect(readArray(state, "decisions")).toHaveLength(1)

  await dialog.getByRole("button", { name: "Eldobom" }).click()
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
})

test("shows a red toast with the translated reason and keeps the decision note when the decision is refused", async ({ page }) => {
  await open(page, "r-refusal-decision", "refusalDecision")
  const note = "A gomb maradjon a kártyán."
  await noteField(page).fill(note)
  const refused = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/decisions")
  )
  await acceptButton(page).click()
  const response = await refused
  expect(response.status()).toBe(409)
  expect(await response.json()).toStrictEqual({ _tag: "Refused", reason: "status" })

  const toast = page.locator('[data-slot="toast"]')
  await expect(toast).toBeVisible()
  await expect(toast.locator("svg.lucide-octagon-x")).toHaveCount(1)
  await expect(toast.locator("svg.lucide-octagon-x")).toHaveClass(/text-destructive/)
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("A tétel jelenlegi állapotában ez a művelet nem végezhető el.")
  await expect(noteField(page)).toHaveValue(note)
  await expect(toast).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: join(evidenceFolder, "refusal-toast.png"), animations: screenshotAnimations })
  await expect(noteField(page)).toBeEnabled()
  await expect(acceptButton(page)).toBeEnabled()
  await expect(changesButton(page)).toBeEnabled()
  await expect(rejectButton(page)).toBeEnabled()
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", id("r-refusal-decision"))
  const beforeRetry = await storedState("r-refusal-decision")
  expect(readArray(beforeRetry, "decisions")).toHaveLength(0)
  expect(readString(beforeRetry, "status")).toBe("waiting-user")

  await acceptButton(page).click()
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
  const state = await storedState("r-refusal-decision")
  expect(readString(state, "status")).toBe("decided")
  const decisions = readArray(state, "decisions")
  expect(decisions).toHaveLength(1)
  const [decision] = decisions
  if (decision === undefined) throw new Error("no decision was stored")
  expect(readString(decision, "note")).toBe(note)
})

test("shows a red toast with the translated reason and keeps the typed comment when the comment is refused", async ({ page }) => {
  await open(page, "r-refusal-comment", "refusalComment")
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  const comment = "Miért került lejjebb a gomb?"
  const field = page.getByLabel("Új megjegyzés az egész tételhez")
  const send = page.getByRole("button", { name: "Küldés", exact: true })
  await field.fill(comment)
  const refused = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/comments")
  )
  await send.click()
  const response = await refused
  expect(response.status()).toBe(409)
  expect(await response.json()).toStrictEqual({ _tag: "Refused", reason: "author" })

  const toast = page.locator('[data-slot="toast"]')
  await expect(toast).toBeVisible()
  await expect(toast.locator("svg.lucide-octagon-x")).toHaveCount(1)
  await expect(toast.locator("svg.lucide-octagon-x")).toHaveClass(/text-destructive/)
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("Ezt a jelölést nem módosíthatod.")
  await expect(field).toHaveValue(comment)
  await expect(field).toBeEnabled()
  await expect(send).toBeEnabled()
  const commentRows = page.locator('[data-slot="item"]').filter({ hasText: comment })
  await expect(commentRows).toHaveCount(0)

  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/comments")
  )
  await send.click()
  expect((await posted).ok()).toBe(true)
  await expect(commentRows).toHaveCount(1)
  await expect(page.getByRole("tab", { name: "Megjegyzések (1)" })).toBeVisible()
  await expect(field).toHaveValue("")
  await expect(field).toBeFocused()
  await page.reload()
  await page.getByRole("tab", { name: "Megjegyzések (1)" }).click()
  await expect(commentRows).toHaveCount(1)
})

test("falls back to the HTTP status when the refused decision body is unreadable", async ({ page }) => {
  await open(page, "r-unreadable-decision", "unreadableDecision")
  const refused = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/decisions")
  )
  await acceptButton(page).click()
  const response = await refused
  expect(response.status()).toBe(409)
  expect(await response.text()).toBe("not a refusal body")

  const toast = page.locator('[data-slot="toast"]')
  await expect(toast).toBeVisible()
  await expect(toast.locator("svg.lucide-octagon-x")).toHaveCount(1)
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("A kérés sikertelen (HTTP 409).")
  await expect(acceptButton(page)).toBeEnabled()
  const state = await storedState("r-unreadable-decision")
  expect(readArray(state, "decisions")).toHaveLength(0)
  expect(readString(state, "status")).toBe("waiting-user")
})

test("falls back to the HTTP status when the refused comment body is unreadable", async ({ page }) => {
  await open(page, "r-unreadable-comment", "unreadableComment")
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  const comment = "Miért került lejjebb a gomb?"
  const field = page.getByLabel("Új megjegyzés az egész tételhez")
  const send = page.getByRole("button", { name: "Küldés", exact: true })
  await field.fill(comment)
  const refused = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/comments")
  )
  await send.click()
  const response = await refused
  expect(response.status()).toBe(409)
  expect(await response.text()).toBe("not a refusal body")

  const toast = page.locator('[data-slot="toast"]')
  await expect(toast).toBeVisible()
  await expect(toast.locator("svg.lucide-octagon-x")).toHaveCount(1)
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("A kérés sikertelen (HTTP 409).")
  await expect(field).toHaveValue(comment)
  await expect(field).toBeEnabled()
  await expect(send).toBeEnabled()
})

test("disables the decision note and the three buttons while the decision request is held open, then re-enables them on refusal", async ({ page }) => {
  await open(page, "r-held-decision", "heldDecision")
  const note = "Az árnyék maradjon a kártyán."
  await noteField(page).fill(note)
  await expect(noteField(page)).toBeEnabled()
  await expect(acceptButton(page)).toBeEnabled()
  await expect(changesButton(page)).toBeEnabled()
  await expect(rejectButton(page)).toBeEnabled()
  let requests = 0
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname.endsWith("/decisions")
    )
      requests += 1
  })
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/decisions")
  )
  await acceptButton(page).click()
  const held = await fetch(`${baseUrl}/fixture/decision-gate?wait`)
  expect(await held.text()).toBe("held")

  await expect(noteField(page)).toBeDisabled()
  await expect(noteField(page)).toHaveValue(note)
  await expect(acceptButton(page)).toBeDisabled()
  await expect(changesButton(page)).toBeDisabled()
  await expect(rejectButton(page)).toBeDisabled()
  expect(requests).toBe(1)
  await attempt(acceptButton(page))
  await attempt(changesButton(page))
  await attempt(rejectButton(page))
  expect(requests).toBe(1)

  const release = await fetch(`${baseUrl}/fixture/decision-gate/release`, {
    method: "POST",
  })
  expect(release.ok).toBe(true)
  const answer = await posted
  expect(answer.status()).toBe(409)
  expect(await answer.json()).toStrictEqual({ _tag: "Refused", reason: "status" })
  const toast = page.locator('[data-slot="toast"]')
  await expect(toast).toBeVisible()
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("A tétel jelenlegi állapotában ez a művelet nem végezhető el.")
  await expect(noteField(page)).toBeEnabled()
  await expect(noteField(page)).toHaveValue(note)
  await expect(acceptButton(page)).toBeEnabled()
  await expect(changesButton(page)).toBeEnabled()
  await expect(rejectButton(page)).toBeEnabled()
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", id("r-held-decision"))
  const refusedState = await storedState("r-held-decision")
  expect(readString(refusedState, "status")).toBe("waiting-user")
  expect(readArray(refusedState, "decisions")).toHaveLength(0)

  const retried = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/decisions")
  )
  await acceptButton(page).click()
  const retryAnswer = await retried
  expect(retryAnswer.ok()).toBe(true)
  const saved: unknown = await retryAnswer.json()
  expect(readString(saved, "outcome")).toBe("accepted")
  expect(readString(saved, "note")).toBe(note)

  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", id("r-held-decision-next"))
  await expect(acceptButton(page)).toBeEnabled()
  const state = await storedState("r-held-decision")
  expect(readString(state, "status")).toBe("decided")
  expect(readArray(state, "decisions")).toHaveLength(1)
})

test("disables the comment field and send button while the comment request is held open", async ({ page }) => {
  await open(page, "r-held-comment", "heldComment")
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  const comment = "A jobb szélre kellene tenni."
  const field = page.getByLabel("Új megjegyzés az egész tételhez")
  const send = page.getByRole("button", { name: "Küldés", exact: true })
  await field.fill(comment)
  let requests = 0
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname.endsWith("/comments")
    )
      requests += 1
  })
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/comments")
  )
  await send.click()
  const held = await fetch(`${baseUrl}/fixture/comment-gate?wait`)
  expect(await held.text()).toBe("held")

  await expect(field).toBeDisabled()
  await expect(field).toHaveValue(comment)
  await expect(send).toBeDisabled()
  expect(requests).toBe(1)
  await attempt(send)
  expect(requests).toBe(1)

  const release = await fetch(`${baseUrl}/fixture/comment-gate/release`, {
    method: "POST",
  })
  expect(release.ok).toBe(true)
  const answer = await posted
  expect(answer.ok()).toBe(true)
  const saved: unknown = await answer.json()
  expect(readString(saved, "author")).toBe("user")
  expect(readString(saved, "text")).toBe(comment)

  await expect(field).toBeEnabled()
  await expect(field).toHaveValue("")
  await expect(field).toBeFocused()
  await expect(send).toBeDisabled()
  await expect(
    page.locator('[data-slot="item"]').filter({ hasText: comment })
  ).toHaveCount(1)
  await expect(page.getByRole("tab", { name: "Megjegyzések (1)" })).toBeVisible()
})

test("shows both submitted rounds and the earlier decision after a real second round", async ({ page }) => {
  await open(page, "r-rounds", "rounds")

  const form = new FormData()
  form.set(
    "meta",
    JSON.stringify({
      ...itemNamed("r-rounds").meta,
      reviewId: id("r-rounds"),
      summary: SECOND_ROUND_SUMMARY,
    })
  )
  const response = await fetch(`${baseUrl}${reviewsRoutes.upload}/`, {
    method: "POST",
    headers: { "X-Review-Desk": "1" },
    body: form,
  })
  expect(response.status).toBe(200)

  await page.reload()
  await page.waitForSelector(
    `[data-testid="fixture-screen"][data-review-id="${id("r-rounds")}"]`
  )
  await page.getByRole("tab", { name: "Körök (2)" }).click()
  const firstRound = page
    .locator('[data-slot="item"]')
    .filter({ has: page.getByText("1. kör", { exact: true }) })
  const secondRound = page
    .locator('[data-slot="item"]')
    .filter({ has: page.getByText("2. kör", { exact: true }) })
  await expect(secondRound).toHaveCount(1)
  await expect(firstRound).toHaveCount(1)

  await expect(secondRound.getByText(SECOND_ROUND_SUMMARY)).toBeVisible()
  await expect(secondRound.getByText("Te döntöttél")).toHaveCount(0)

  await expect(firstRound.getByText("a súgó a kártya alatt nyílik meg")).toBeVisible()
  await expect(firstRound.getByText("Te döntöttél")).toBeVisible()
  await expect(firstRound.getByText("Elfogadva változtatással", { exact: true })).toBeVisible()
  await expect(firstRound.getByText(ROUND_NOTE)).toBeVisible()
  await expect(secondRound.getByText(ROUND_NOTE)).toHaveCount(0)

  await page.screenshot({ path: join(evidenceFolder, "round-history.png") })
})

test("shows the five fact rows from the controlled clock in separate label and value columns", async ({ page }) => {
  await open(page, "r-price", "facts")
  await page.getByRole("tab", { name: "Adatok" }).click()

  const facts = page.locator("dl")
  await expect(facts.locator("dt")).toHaveText([
    "Issue",
    "Munkamenet",
    "Oldal",
    "Címkék",
    "Érkezett",
  ])
  const rows = facts.locator("> div")
  await expect(rows).toHaveCount(5)
  for (const row of await rows.all()) {
    await expect(row.locator("dt")).toHaveCount(1)
    await expect(row.locator("dd")).toHaveCount(1)
    const label = await row.locator("dt").boundingBox()
    const value = await row.locator("dd").boundingBox()
    if (label === null || value === null)
      throw new Error("a fact row has no label or value box")
    expect(value.x).toBeGreaterThanOrEqual(label.x + label.width)
  }
  await expect(facts.locator("dd").nth(0)).toHaveText("SHOP-101 · Termékkártya és terméklista")
  await expect(facts.locator("dd").nth(1)).toHaveText("s-w27")
  await expect(facts.locator("dd").nth(2)).toHaveText("Pénztár")
  await expect(facts.locator("dd").nth(3).locator('[data-slot="badge"]')).toHaveText([
    "mobil",
    "kosár",
  ])
  await expect(facts.locator("dd").nth(4)).toHaveText("25 perce")

  await page.route(`**${eventsRoutes.stream}`, async (route) => {
    const response = await route.fetch()
    await expect(response).toBeOK()
    const event = await response.text()
    const title = '"title":"Termékkártya és terméklista"'
    expect(event).toContain(title)
    await route.fulfill({ contentType: "text/event-stream", body: event.replace(title, '"title":""') })
  })
  await page.reload()
  await page.getByRole("tab", { name: "Adatok" }).click()
  await expect(facts.locator("dd").nth(0)).toBeVisible()
  expect(await facts.locator("dd").nth(0).textContent()).toBe("SHOP-101")
  await capture(page, "item-facts.png", shared.scenarios.desktopWidth, fileURLToPath(
    evidenceUrl(suite.factsEvidence)
  ))
})

test("hides the whole tags row for an item saved with an empty tag list and shows one row on the control item", async ({ page }) => {
  await open(page, "r-plain", "facts")
  await page.getByRole("tab", { name: "Adatok" }).click()
  await expect(page.getByText("Címkék")).toHaveCount(0)
  await expect(page.locator("dl").locator("dt")).toHaveCount(4)

  await open(page, "r-price", "facts")
  await page.getByRole("tab", { name: "Adatok" }).click()
  await expect(page.getByText("Címkék")).toHaveCount(1)
  const row = page.locator("dl").locator("> div").filter({ hasText: "Címkék" })
  await expect(row).toHaveCount(1)
  await expect(row.locator('[data-slot="badge"]')).toHaveText(["mobil", "kosár"])
})
