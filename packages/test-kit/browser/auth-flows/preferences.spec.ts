import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme/config"
import { expect, type Route } from "@playwright/test"
import { createReader } from "../../../../scripts/browser/accounts.mts"
import { signIn } from "@easter-review-desk/browser-harness/browser/login"
import { chooseMode, chooseTheme, modeControl, preferenceResponse, themeControl, waitForTheme } from "@easter-review-desk/browser-harness/browser/preferences"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { cached, capture, interactive, saved, setCache, signOut, test } from "./preferences.ts"

test.use({ colorScheme: "light" })

test("first sign-in follows the system and exposes every choice by name", async ({ page, desk }) => {
  const user = createReader(desk.store, desk.url)
  await page.goto(desk.url)
  await signIn(page, user)
  await interactive(page)
  expect(await saved(page)).toEqual({ theme: null, mode: null, language: null })
  await waitForTheme(page, "eggproject", "light")
  await capture(page, "web-system-light")
  await page.emulateMedia({ colorScheme: "dark" })
  await waitForTheme(page, "eggproject", "dark")
  await capture(page, "web-system-dark")

  await themeControl(page).click()
  await expect(page.getByRole("option")).toHaveText(themeConfig.themes.map(item => item.label))
  await page.keyboard.press("Escape")
  const group = modeControl(page)
  for (const name of ["Világos", "Sötét", "Rendszer"]) {
    await expect(group.getByRole("button", { name, exact: true })).toBeVisible()
  }
  await expect(group.getByRole("button", { pressed: true })).toHaveText("Rendszer")
})

test("both tabs follow each saved choice without navigation", async ({ signedIn: page, desk }) => {
  const other = await page.context().newPage()
  await withRelease(async () => {
    await other.goto(desk.url)
    await interactive(other)
    const navigations: string[] = []
    other.on("framenavigated", frame => {
      if (frame === other.mainFrame()) navigations.push(frame.url())
    })
    await chooseTheme(page, "Klasszikus")
    await waitForTheme(other, "klasszikus", "light")
    await chooseMode(page, "Sötét")
    const expected = { theme: "klasszikus", mode: "dark" }
    for (const target of [page, other]) {
      await waitForTheme(target, expected.theme, "dark")
      expect(await cached(target)).toEqual(expected)
    }
    expect(await saved(page)).toEqual({ ...expected, language: null })
    expect(navigations).toEqual([])
  }, () => other.close())
})

for (const failure of ["500", "abort"] as const) {
  test("failed preferences PATCH restores the previous choice: " + failure, async ({ signedIn: page }) => {
    await chooseTheme(page, "Klasszikus")
    await chooseMode(page, "Sötét")
    const previous = { theme: "klasszikus", mode: "dark" }
    expect(await saved(page)).toEqual({ ...previous, language: null })
    const held = Promise.withResolvers<Route>()
    await page.route(new URL(preferencesPath, page.url()).href, route => {
      if (route.request().method() !== "PATCH") return route.continue()
      held.resolve(route)
      return Promise.resolve()
    })
    if (failure === "500") {
      await themeControl(page).click()
      await page.getByRole("option", { name: "EggProject" }).click()
    } else await modeControl(page).getByText("Világos", { exact: true }).click()
    const route = await held.promise
    const optimistic = failure === "500" ? { ...previous, theme: "eggproject" } : { ...previous, mode: "light" }
    await withRelease(async () => {
      await expect(themeControl(page)).toBeDisabled()
      for (const button of await modeControl(page).getByRole("button").all()) await expect(button).toBeDisabled()
      await expect(page.locator("html")).toHaveAttribute("data-theme", optimistic.theme)
      await expect(page.locator("html")).toHaveAttribute("data-mode", optimistic.mode)
      expect(await cached(page)).toEqual(optimistic)
    }, () => failure === "500" ? route.fulfill({ status: 500 }) : route.abort())
    await expect(page.getByText("A téma mentése nem sikerült.", { exact: true })).toBeVisible()
    await expect(themeControl(page)).toBeEnabled()
    await waitForTheme(page, "klasszikus", "dark")
    expect(await cached(page)).toEqual(previous)
    expect(await saved(page)).toEqual({ ...previous, language: null })
  })
}

test("a failed mode save keeps another tab's newer theme", async ({ signedIn: page, desk }) => {
  await chooseTheme(page, "Klasszikus")
  await chooseMode(page, "Sötét")
  const other = await page.context().newPage()
  await withRelease(async () => {
    await other.goto(desk.url)
    await interactive(other)
    const held = Promise.withResolvers<Route>()
    await page.route(new URL(preferencesPath, desk.url).href, route => { held.resolve(route) }, { times: 1 })
    await modeControl(page).getByText("Világos", { exact: true }).click()
    const route = await held.promise
    await withRelease(async () => {
      expect(route.request().method()).toBe("PATCH")
      await waitForTheme(other, "klasszikus", "light")
      await chooseTheme(other, "EggProject")
      await waitForTheme(page, "eggproject", "light")
    }, () => route.fulfill({ status: 500 }))
    await expect(page.getByText("A téma mentése nem sikerült.", { exact: true })).toBeVisible()
    for (const tab of [page, other]) {
      await waitForTheme(tab, "eggproject", "dark")
      expect(await cached(tab)).toEqual({ theme: "eggproject", mode: "dark" })
    }
    expect(await saved(page)).toEqual({ theme: "eggproject", mode: "dark", language: null })
  }, () => other.close())
})

for (const order of ["oldest", "newest"]) {
  test(`two failed mode saves restore the original system choice (${order} first)`, async ({ signedIn: page, desk }) => {
    const other = await page.context().newPage()
    await withRelease(async () => {
      await other.goto(desk.url)
      await interactive(other)
      const empty = { theme: null, mode: null }
      expect(await saved(page)).toEqual({ ...empty, language: null })
      expect(await cached(page)).toEqual(empty)
      const pending = []
      for (const [tab, next, label, mode] of [
        [page, other, "Sötét", "dark"],
        [other, page, "Világos", "light"],
      ] as const) {
        const held = Promise.withResolvers<Route>()
        await tab.route(new URL(preferencesPath, desk.url).href, route => { held.resolve(route) }, { times: 1 })
        await modeControl(tab).getByText(label, { exact: true }).click()
        const route = await held.promise
        expect(route.request().method()).toBe("PATCH")
        pending.push({ tab, route })
        await waitForTheme(next, "eggproject", mode)
      }
      if (order === "newest") pending.reverse()
      for (const { tab, route } of pending) {
        await route.fulfill({ status: 503 })
        await expect(tab.getByText("A téma mentése nem sikerült.", { exact: true })).toBeVisible()
      }
      expect(await saved(page)).toEqual({ ...empty, language: null })
      for (const tab of [page, other]) {
        expect(await cached(tab)).toEqual(empty)
        await expect(modeControl(tab).getByRole("button", { pressed: true })).toHaveText("Rendszer")
        await expect(tab.locator("html")).toHaveAttribute("data-mode", "light")
      }
      await other.reload()
      await interactive(other)
      expect(await cached(other)).toEqual(empty)
      await expect(modeControl(other).getByRole("button", { pressed: true })).toHaveText("Rendszer")
    }, () => other.close())
  })
}

test("a null response keeps the local theme and mode", async ({ signedIn: page }) => {
  const choice = { theme: "klasszikus", mode: "dark" } as const
  await setCache(page, choice)
  const [response] = await Promise.all([preferenceResponse(page, "GET"), page.reload()])
  expect(await response.json()).toEqual({ theme: null, mode: null, language: null })
  await interactive(page)
  await waitForTheme(page, choice.theme, choice.mode)
  expect(await cached(page)).toEqual(choice)
})

test("on sign-out both keys clear and each account recovers its own choice", async ({ page, desk }) => {
  const first = createReader(desk.store, desk.url)
  const second = createReader(desk.store, desk.url)
  await page.goto(desk.url)
  await signIn(page, first)
  await chooseTheme(page, "Klasszikus")
  await chooseMode(page, "Sötét")
  await signOut(page)
  expect(await cached(page)).toEqual({ theme: null, mode: null })
  await waitForTheme(page, "eggproject", "light")
  await signIn(page, second)
  await chooseMode(page, "Világos")
  await signOut(page)
  await signIn(page, first)
  await waitForTheme(page, "klasszikus", "dark")
  await signOut(page)
  await signIn(page, second)
  await waitForTheme(page, "eggproject", "light")
  expect(await saved(page)).toEqual({ theme: null, mode: "light", language: null })
})

test("after server-side sign-out the next account inherits no choices", async ({ desk, signedIn: page }) => {
  const next = createReader(desk.store, desk.url)
  await chooseTheme(page, "Klasszikus")
  await chooseMode(page, "Sötét")
  // The server ends the session without the account dialog's local cleanup.
  const response = await page.request.post(desk.url + "/api/auth/sign-out", {
    headers: { origin: desk.url }, data: {},
  })
  expect(response.ok()).toBe(true)
  await page.reload()
  await expect(page.getByLabel("Jelszó")).toBeVisible()
  expect(await cached(page)).toEqual({ theme: "klasszikus", mode: "dark" })
  await signIn(page, next)
  await interactive(page)
  await waitForTheme(page, "eggproject", "light")
  expect(await cached(page)).toEqual({ theme: null, mode: null })
})
