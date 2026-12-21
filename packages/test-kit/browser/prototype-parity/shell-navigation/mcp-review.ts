import { expect, type Page } from "@playwright/test"
import { Schema } from "effect"
import { join } from "node:path"
import { clickMenuLabel, saveDecisionThroughPanel } from "../../app-routes/reads.ts"
import { evidenceRoot, parity } from "../config.ts"

export async function reviewThroughMcp(page: Page, desk: string, token: string) {
  const version = "2026-07-28"
  async function call(name: string, args: object) {
    const method = "tools/call"
    const response = await fetch(desk + "/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer " + token, accept: "application/json, text/event-stream",
        "content-type": "application/json", "mcp-method": method, "mcp-name": name, "mcp-protocol-version": version,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: {
        name, arguments: args, _meta: {
          "io.modelcontextprotocol/protocolVersion": version,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      } }),
    })
    expect(response.status).toBe(200)
    const result: unknown = await response.json()
    expect(result, JSON.stringify(result)).toHaveProperty("result.structuredContent")
    return Schema.decodeUnknownSync(Schema.Struct({ result: Schema.Struct({ structuredContent: Schema.Unknown }) }))(result).result.structuredContent
  }
  const open = async () => Schema.decodeUnknownSync(Schema.Struct({ session_id: Schema.NonEmptyString }))(await call("session_open", {}))
  const first = await open()
  const second = await open()
  const review = {
    kind: "text", title: "Gombfelirat", question: "Érthető az új felirat?",
    before: { label: "Eredeti", text: "OK" }, after: { label: "Új", text: "Mentés" },
    markers: [{ n: 1, note: "A felirat megnevezi a műveletet.", passage: { side: "after", quote: "Mentés" } }],
  }
  const saved = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String, url: Schema.String }))(
    await call("review_send", { ...first, review }))
  expect(await call("review_get", first)).toMatchObject({ reviews: [{ id: saved.id }] })
  expect(await call("review_get", second)).toEqual({ reviews: [] })
  await page.goto(saved.url)
  await expect(page.getByRole("button", { name: "Elfogadom", exact: true })).toBeVisible()
  await page.screenshot({ ...parity.screenshot, path: join(evidenceRoot, "../issue-475/review.png") })
  const note = "A felirat egyértelmű."
  const decision = await saveDecisionThroughPanel(page, { note, button: "Elfogadom" })
  expect(await call("review_get", { review_id: saved.id })).toMatchObject({ decisionId: decision.id, note })
  await clickMenuLabel(page, "Döntések")
  await page.getByRole("button", { name: decision.id + " részletei", exact: true }).click()
  const panel = page.getByRole("dialog", { name: "Döntés részletei" })
  await expect(panel.getByText(note, { exact: true })).toBeVisible()
  await page.screenshot({ ...parity.screenshot, path: join(evidenceRoot, "../issue-475/decision.png") })
}
