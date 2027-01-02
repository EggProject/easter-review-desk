import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import { invalidAddress, screenText, validAddress, type PanelState } from "../../fixtures/i18n-screens/extension-screens.ts"

export async function saveAddress(page: Page, language: Language) {
  const { options, error } = screenText[language]
  const input = page.getByRole("textbox", { name: options.address })
  const save = page.getByRole("button", { name: options.save, exact: true })
  await save.click()
  await expect(input).toBeFocused()
  await expect(input).toHaveAccessibleDescription(error.addressRequired)
  await input.fill(invalidAddress)
  await input.press("Enter")
  await expect(input).toBeFocused()
  await expect(input).toHaveAccessibleDescription(error.invalidDeskAddress)
  await input.fill(validAddress)
  await input.press("Enter")
  await expect(page.locator("output")).toHaveText(options.saved)
  await expect(input).toHaveValue(validAddress)
  return { address: await input.inputValue(), saved: await page.locator("output").innerText() }
}

export async function signInAndOut(page: Page, language: Language) {
  const { options } = screenText[language]
  const { account, signIn, signOut, description } = options.connection
  await expect(page.getByText(description, { exact: true })).toBeVisible()
  await expect(page.locator('input[type="password"], #desk-key')).toHaveCount(0)
  await expect(page.getByText(options.key, { exact: true })).toHaveCount(0)
  const start = page.getByRole("button", { name: signIn, exact: true })
  await page.getByRole("textbox", { name: options.address }).focus()
  await page.keyboard.press("Tab")
  await expect(start).toBeFocused()
  await start.press("Enter")
  await expect(page.getByText(account, { exact: true })).toBeVisible()
  await expect(page.getByText("Ada Example", { exact: true })).toBeVisible()
  await expect(start).toHaveCount(0)
  const disconnect = page.getByRole("button", { name: signOut })
  await expect(disconnect).toBeFocused()
  await disconnect.press("Enter")
  await expect(start).toBeEnabled()
  await expect(start).toBeFocused()
  await expect(page.getByText("Ada Example", { exact: true })).toHaveCount(0)
  const input = page.getByRole("textbox", { name: options.address })
  await input.fill(invalidAddress)
  for (const action of [start, start, page.getByRole("button", { name: options.save, exact: true })]) {
    await action.click()
    await expect(input).toBeFocused()
    await expect(input).toHaveAccessibleDescription(screenText[language].error.invalidDeskAddress)
  }
}

declare const chrome: { runtime: { openOptionsPage: () => Promise<void> } }

async function rejectSettings(page: Page, language: Language) {
  const { submit } = screenText[language]
  const opening = await page.evaluateHandle(() => {
    const open = chrome.runtime.openOptionsPage
    let calls = 0
    chrome.runtime.openOptionsPage = () => {
      calls++
      return calls === 2 ? Promise.reject(new Error("Settings unavailable")) : Promise.resolve()
    }
    return {
      calls: () => calls,
      restore: () => { chrome.runtime.openOptionsPage = open },
    }
  })
  try {
    const action = page.getByRole("button", { name: submit.settings })
    const failure = page.getByText(submit.settingsFailed, { exact: true })
    await action.click()
    expect(await opening.evaluate(mock => mock.calls())).toBe(1)
    await expect(failure).toHaveCount(0)
    await action.click()
    await expect(failure).toBeVisible()
    expect(await opening.evaluate(mock => mock.calls())).toBe(2)
  } finally {
    await opening.evaluate(mock => { mock.restore() })
    await opening.dispose()
  }
}

export async function checkPanelState(page: Page, language: Language, state: PanelState) {
  const { panel, submit, error } = screenText[language]
  const draw = page.getByRole("button", { name: panel.draw })
  const send = page.locator('[data-slot="submit"]')
  if (state === "restricted") {
    await expect(draw).toBeDisabled()
    await expect(draw).toHaveAccessibleDescription(panel.restricted)
  } else if (state === "reload") {
    const help = page.locator("#drawing-help")
    await expect(help).toBeVisible()
    await expect(help).toContainText(panel.reloadHint)
    await page.getByRole("button", { name: panel.reload }).click()
    await expect(help).toHaveCount(0)
    await expect(draw).toBeEnabled()
    await page.locator('[data-mark-id="mark-a"]').getByRole("button").click()
    await expect(page.locator("[data-mark-id]")).toHaveCount(0)
    await expect(send).toBeDisabled()
    await expect(send).toHaveAccessibleDescription(submit.addMark)
  } else if (state === "sending") {
    await expect(draw).toBeDisabled()
    await expect(send).toBeDisabled()
    await expect(send).toHaveText(submit.sending)
    await expect(send).toHaveAccessibleDescription(submit.pending)
    await expect(page.getByRole("textbox")).toBeDisabled()
  } else {
    await expect(page.getByText(error.missingDeskAddress, { exact: true })).toBeVisible()
    await expect(send).toBeDisabled()
    await expect(send).toHaveAccessibleDescription(submit.addServer)
    await rejectSettings(page, language)
  }
}

export async function usePanel(page: Page, language: Language) {
  const { panel, mark, submit } = screenText[language]
  const draw = page.getByRole("button", { name: panel.draw })
  await draw.click()
  await expect(draw).toHaveAttribute("aria-pressed", "true")
  await draw.click()
  await expect(draw).toHaveAttribute("aria-pressed", "false")
  const note = page.getByRole("textbox", { name: mark.note })
  await note.fill("B")
  const color = page.locator("#color-mark-a")
  const session = page.getByRole("combobox", { name: panel.session })
  const issue = page.getByRole("combobox", { name: panel.issue })
  for (const [trigger, key, label] of [
    [color, "ArrowDown", mark.green], [session, "ArrowDown", "Alpha"], [issue, "End", "RD-2"],
  ] as const) {
    await trigger.click()
    await expect(trigger).toHaveAttribute("aria-expanded", "true")
    await page.keyboard.press(key)
    await page.keyboard.press("Enter")
    await expect(trigger).toHaveAttribute("aria-expanded", "false")
    await expect(trigger).toHaveText(label)
  }
  await expect(note).toHaveValue("B")
  const state = {
    note: await note.inputValue(), color: await color.innerText(),
    session: await session.innerText(), issue: await issue.innerText(),
  }
  const send = page.getByRole("button", { name: submit.send, exact: true })
  await send.click()
  await expect(page.getByText(submit.sent, { exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: submit.open })).toHaveAttribute("href", validAddress + "/submissions")
  await expect(page.locator("[data-mark-id]")).toHaveCount(0)
  await expect(send).toBeDisabled()
  await expect(send).toHaveAccessibleDescription(submit.addMark)
  await expect(page.getByText(panel.empty, { exact: true })).toBeVisible()
  await expect(page.locator('[data-slot="empty-description"]')).toHaveText(panel.start.replace(/<\/?(?:key|intro)>/gu, ""))
  return state
}
