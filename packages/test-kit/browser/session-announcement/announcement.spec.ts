import { config } from "@easter-review-desk/browser-harness/config"
import { suite } from "./config.ts"
import { expect } from "@playwright/test"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { SessionIdentity } from "@easter-review-desk/http-contract/sessions/group"
import { SubmitRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { Schema } from "effect"
import { evidence, test } from "./fixture.ts"

const session = Schema.decodeUnknownSync(Schema.fromJsonString(SessionIdentity))
const review = Schema.decodeUnknownSync(SnapshotResponse)
const submission = Schema.decodeUnknownSync(Submission)
const submitRequest = Schema.decodeUnknownSync(SubmitRequest)

test("groups and filters both announced reviews and persists both selected assignments", async ({ desk, page, request }) => {
  const { url, reviews, announcements } = desk
  const identities = announcements.map((body) => session(body).id)
  expect(identities).toStrictEqual(["worker-22", "worker-27"])
  expect(reviews.map(({ sessionId }) => sessionId)).toStrictEqual(identities)
  for (const { sessionId } of reviews) {
    const response = await request.get(`${url}/api/sessions/${sessionId}`)
    expect(response.status()).toBe(200)
    expect(session(await response.text())).toStrictEqual({ id: sessionId })
  }

  const sample = submitRequest(await (await request.get(`${url}/probe/cart`)).json())
  const submissions = []
  for (const { sessionId } of reviews) {
    const response = await request.post(`${url}/api/submissions/`, {
      data: { ...sample, pageTitle: `Beküldés: ${sessionId}` },
    })
    expect(response.status(), await response.text()).toBe(200)
    submissions.push({ saved: submission(await response.json()), sessionId })
  }

  await page.goto(url)
  await expect(page.getByText("Várakozók", { exact: true }).first()).toBeVisible()
  await page.getByRole("group", { name: "Csoportosítás", exact: true }).getByRole("button", { name: "Munkamenet", exact: true }).click()
  const rows = page.locator('[id^="inbox-row-"]')
  await expect(rows).toHaveCount(2)
  for (const { id, sessionId } of reviews) {
    await expect(page.getByRole("heading", { name: `${sessionId} (1)`, exact: true })).toBeVisible()
    const row = page.locator(`#inbox-row-${id}`)
    await expect(row.locator('[data-slot="badge"]').getByText(sessionId, { exact: true })).toBeVisible()
    await row.click()
    await expect(row).toHaveAttribute("aria-current", "true")
    await page.getByRole("button", { name: `Szűrés erre a sessionre: ${sessionId}`, exact: true }).click()
    await expect(rows).toHaveCount(1)
    await expect(rows).toHaveAttribute("id", `inbox-row-${id}`)
    await page.getByRole("button", { name: "Sessionszűrő törlése", exact: true }).click()
    await expect(rows).toHaveCount(2)
  }
  await evidence(page, "session-rows.png")

  await page.setViewportSize({ width: config.browser.viewport.width, height: suite.viewportHeight })
  await page.goto(`${url}${suite.assignmentBase}`)
  for (const [index, { saved, sessionId }] of submissions.entries()) {
    await page.getByRole("button", { name: `Hozzárendelés: ${saved.pageTitle}`, exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Mihez tartozik?" })
    const save = dialog.getByRole("button", { name: "Hozzárendelés", exact: true })
    await expect(dialog.getByRole("button", { name: "Mégse", exact: true })).toBeVisible()
    await expect(dialog.getByRole("combobox", { name: "Issue", exact: true })).toBeVisible()
    await expect(save).toBeDisabled()
    await dialog.getByRole("combobox", { name: "Munkamenet", exact: true }).click()
    await expect(page.getByRole("option")).toHaveText(["Nincs megadva", ...identities])
    if (index === 0) await evidence(page, "session-choices.png")
    await page.getByRole("option", { name: sessionId, exact: true }).click()
    await expect(save).toBeEnabled()
    const response = page.waitForResponse(`${url}/api/submissions/${saved.id}/assignment`)
    await save.click()
    const assigned = await response
    expect(assigned.status()).toBe(200)
    expect(submission(await assigned.json())).toMatchObject({ id: saved.id, sessionId })
    await expect(dialog).toBeHidden()
  }
  await page.reload()
  for (const { saved, sessionId } of submissions) {
    const card = page.locator('[data-slot="card"]').filter({ hasText: saved.pageTitle })
    await expect(card.locator('[data-slot="badge"]')).toHaveText(sessionId)
  }

  expect((await request.post(`${url}/probe/restart`)).status()).toBe(204)
  const restarted = await request.get(`${url}/api/sessions/worker-restarted`)
  expect(restarted.status()).toBe(200)
  expect(session(await restarted.text())).toStrictEqual({ id: "worker-restarted" })
  await page.goto(url)
  for (const original of reviews) {
    const { id, title } = original
    const response = await request.get(`${url}/api/reviews/${id}`)
    expect(response.status()).toBe(200)
    expect(review(await response.json())).toMatchObject(original)
    await expect(page.locator(`#inbox-row-${id}`).getByText(title, { exact: true })).toBeVisible()
  }
})
