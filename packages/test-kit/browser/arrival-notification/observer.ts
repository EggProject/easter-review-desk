import type { BrowserContext, Page } from "@playwright/test"
import { Schema } from "effect"

const notificationRecord = Schema.Struct({ title: Schema.String, body: Schema.String })
const notificationRecords = Schema.decodeUnknownSync(Schema.Array(notificationRecord))
const permissionRequests = Schema.decodeUnknownSync(Schema.NumberFromString)

export async function observeNotifications(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const Original = window.Notification
    const records: { title: string; body: string }[] = []
    let permissionRequestCount = 0
    class ObservedNotification extends Original {
      constructor(title: string, options?: NotificationOptions) {
        super(title, options)
        records.push({
          title,
          body: typeof options?.body === "string" ? options.body : "",
        })
        document.documentElement.dataset.arrivalNotifications = JSON.stringify(records)
      }
      static get permission(): NotificationPermission {
        return Original.permission
      }
      static requestPermission(callback?: NotificationPermissionCallback): Promise<NotificationPermission> {
        permissionRequestCount += 1
        document.documentElement.dataset.arrivalPermissionRequests = String(permissionRequestCount)
        return callback === undefined
          ? Original.requestPermission()
          : Original.requestPermission(callback)
      }
    }
    Object.defineProperty(window, "Notification", {
      value: ObservedNotification,
      configurable: true,
      writable: true,
    })
  })
}

export async function readNotifications(
  page: Page
): Promise<ReadonlyArray<{ readonly title: string; readonly body: string }>> {
  const raw = await page.evaluate(() => document.documentElement.dataset.arrivalNotifications ?? "[]")
  return notificationRecords(JSON.parse(raw))
}

export async function readPermissionRequests(page: Page): Promise<number> {
  const raw = await page.evaluate(() => document.documentElement.dataset.arrivalPermissionRequests ?? "0")
  return permissionRequests(raw)
}
