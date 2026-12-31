import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import webSettings from "@easter-review-desk/review-state/config.json" with { type: "json" }
import { video } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/video"
import { recording } from "../../goldens/review-flows/ordinary-viewers/video.ts"
import { catalogues } from "../app-routes/decision-language.ts"

// Independent role expectations from @videojs/react/i18n/locales/{hu,en}.
// Only the active pack and the fixture's own positions may reach the collector.
const controls = {
  hu: {
    play: "Lejátszás", seek: "Tekerés", full: "Teljes képernyő", speed: "Lejátszási sebesség",
    current: "Aktuális idő", duration: "Hossz", unknown: "A média nem töltődött be, ismeretlen hossz.",
  },
  en: {
    play: "Play", seek: "Seek", full: "Enter fullscreen", speed: "Playback rate",
    current: "Current time", duration: "Duration", unknown: "Media not loaded, unknown time.",
  },
}

function position(language: Language, seconds: number) {
  const spoken = new Intl.NumberFormat(language, { style: "unit", unit: "second", unitDisplay: "long" })
  const current = spoken.format(Math.floor(seconds))
  const duration = spoken.format(recording.duration)
  return language === "hu" ? `${current} / ${duration}` : `${current} of ${duration}`
}

function timestamp(language: Language, seconds: number) {
  const clock = new Intl.NumberFormat(language, {
    minimumIntegerDigits: webSettings.clock.secondDigits,
    minimumFractionDigits: webSettings.clock.fractionDigits,
    maximumFractionDigits: webSettings.clock.fractionDigits,
  })
  return `0:${clock.format(seconds)}`
}

export async function checkPlayer(page: Page, language: Language, seconds: number) {
  const player = page.locator('[data-slot="media-player"]')
  const labels = controls[language]
  const words = catalogues[language].video
  const speed = `${labels.speed}, 1×`
  await expect(player).toHaveAttribute("aria-label", words.recording)
  for (const name of [labels.play, labels.full, speed]) {
    await expect(player.getByRole("button", { name, exact: true })).toBeVisible()
  }
  await expect(player.getByRole("button", { name: speed, exact: true })).toHaveText("1x")
  const slider = player.getByRole("slider", { name: labels.seek, exact: true })
  await expect(slider).toHaveAttribute("aria-valuetext", position(language, seconds))
  const times = player.locator('[data-slot="media-player-time"] time')
  await expect(times).toHaveCount(2)
  await expect(times.first()).toHaveAttribute("aria-label", labels.current)
  await expect(times.last()).toHaveAttribute("aria-label", labels.duration)
  await expect(page.getByTestId("video-current-time")).toHaveText(`${words.currentTime} ${timestamp(language, seconds)}`)
  const timeline = page.getByRole("group", { name: words.timeline, exact: true })
  for (const marker of video.timestamps) {
    const time = timestamp(language, marker.seconds)
    const name = words.marker.replace("{{n, number(useGrouping: false)}}", String(marker.n)).replace("{{time}}", time)
    await expect(timeline.getByRole("button", { name, exact: true })).toBeVisible()
    await expect(page.getByTestId("video-mark-row").nth(marker.n - 1).getByText(time, { exact: true })).toBeVisible()
  }
  const frames = page.getByRole("group", { name: words.frameControls, exact: true })
  for (const name of [words.stepBackward, words.stepForward]) {
    await expect(frames.getByRole("button", { name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole("button", { name: words.markHere, exact: true })).toBeVisible()
}

export function playerFixtures(language: Language, seconds: number) {
  const labels = controls[language]
  const spoken = new Intl.NumberFormat(language, { style: "unit", unit: "second", unitDisplay: "long" })
  const time = spoken.format(Math.floor(seconds))
  const seek = language === "hu" ? `Ugrás ide: ${time}` : `Seeked to ${time}`
  const timestamps = [recording.time, seconds, ...video.timestamps.map(marker => marker.seconds)]
  return [
    ...Object.values(labels), `${labels.speed}, 1×`, "x", position(language, recording.time), position(language, seconds), seek,
    ...timestamps.map(value => timestamp(language, value)),
  ]
}

export async function seekToMark(page: Page, language: Language) {
  const first = video.timestamps[0]
  await page.getByRole("group", { name: catalogues[language].video.timeline, exact: true })
    .getByRole("button").first().click()
  await expect(page.locator("video")).toHaveJSProperty("currentTime", first.seconds)
  await expect(page.locator("video")).toHaveJSProperty("seeking", false)
  return first.seconds
}

export async function checkShortcuts(page: Page, language: Language) {
  const shortcuts = page.locator('[data-slot="media-player-shortcuts"]')
  const { video: words, ui } = catalogues[language]
  await expect(shortcuts).toBeVisible()
  await expect(shortcuts.locator("dl")).toHaveAttribute("aria-label", words.keys)
  await expect(shortcuts.getByRole("button", { name: ui.close, exact: true })).toBeVisible()
  for (const label of [words.playPause, words.volume, words.speed, words.frame, words.fullscreen]) {
    await expect(shortcuts.getByText(label, { exact: true })).toBeVisible()
  }
}
