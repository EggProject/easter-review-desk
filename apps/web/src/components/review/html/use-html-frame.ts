import { useEffectEvent, useLayoutEffect, useRef } from "react"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import {
  frameBindingPath,
  type DeskMessage,
  type FrameBinding,
  type FrameMessage,
  type FrameProbe,
} from "@easter-review-desk-mcp/contract/frame/messages"
import { toast } from "@/components/ui/toast"
import { deskMarks, marksOnPage } from "@/lib/html-marks"
import { frameReady, frameToken, fromFrame, parseFrameMessage } from "@/lib/html-marks-messages"
import type { HtmlBundle } from "@easter-review-desk-mcp/contract/domain/media"

export type FrameDraft = Extract<FrameMessage, { desk: "draft" }>
type FrameStatus = Extract<FrameMessage, { desk: "status" }>
export type HtmlFrameStatus = {
  page: string
  viewport?: FrameStatus
}

export interface HtmlFrameMarks {
  reviewId: string
  round: number
  entryPath: string
  bundle: HtmlBundle
  markers: readonly Marker[]
  selectedId?: string
  draft?: FrameDraft
  capturing?: boolean
  visible?: boolean
  picking: boolean
  onStatus(status: HtmlFrameStatus | undefined): void
  onDraft(draft: FrameDraft | undefined, page: string): boolean
  onCancel(): void
}

async function failureReason(response: Response) {
  const body = (await response.text()).trim()
  if (body !== "") return body
  const status = response.statusText.trim()
  return status === "" ? `HTTP ${String(response.status)}` : status
}

function matchesPage(binding: FrameBinding, settings: HtmlFrameMarks) {
  const { entryPath, bundle, reviewId, round } = settings
  if (binding.reviewId !== reviewId || binding.round !== round) return false
  if (binding.path === entryPath) return true
  const prefix = entryPath.slice(0, -bundle.entry.length)
  return binding.path.startsWith(prefix) && Object.hasOwn(bundle.files, binding.path.slice(prefix.length))
}

export function useHtmlFrame(src: string | undefined, settings: HtmlFrameMarks | undefined) {
  const iframe = useRef<HTMLIFrameElement>(null)
  const load = useRef<() => void>(undefined)
  const post = useRef<(message: DeskMessage) => void>(undefined)
  const sync = useRef<() => void>(undefined)
  const current = useEffectEvent(() => settings)
  const enabled = settings !== undefined

  useLayoutEffect(() => {
    if (!src || !enabled) return
    const url = new URL(frameBindingPath, src)
    const retired = new Set<string>()
    let active: (FrameBinding & { replySignal: string }) | undefined
    let pending: { binding: FrameBinding; request: AbortController } | undefined
    let buffered: { token: string; status: FrameStatus } | undefined
    let challenge: string | undefined
    let lastMarks: string | undefined
    let lastPicking: boolean | undefined
    const draftPayload = (draft: FrameDraft | undefined) => draft
      ? { selector: draft.anchor.selector, x: draft.x, y: draft.y, w: draft.w, h: draft.h }
      : null
    function marksMessage(settings: HtmlFrameMarks, path: string, draft: FrameDraft | undefined): DeskMessage {
      return {
        desk: "marks", visible: settings.visible ?? true,
        marks: deskMarks(marksOnPage(settings.markers, settings.entryPath, path), settings.selectedId),
        draft: draftPayload(draft),
      }
    }

    function reset() {
      if (active) {
        retired.add(active.token)
        const settings = current()
        settings?.onStatus(undefined)
        settings?.onDraft(undefined, active.path)
      }
      pending?.request.abort()
      pending = undefined
      active = undefined
      challenge = undefined
      lastMarks = undefined
      lastPicking = undefined
    }

    post.current = (message) => {
      if (!active) return
      // The WindowProxy can survive navigation, so only echo the public challenge.
      const envelope = message.desk === "marks" ? { ...message, token: active.replySignal } : message
      iframe.current?.contentWindow?.postMessage(envelope, "*")
    }

    sync.current = () => {
      const settings = current()
      if (!active || !settings) return
      const { draft, picking } = settings
      const message = marksMessage(settings, active.path, draft)
      const serialized = JSON.stringify(message)
      if (!settings.capturing && serialized !== lastMarks) {
        post.current?.(message)
        lastMarks = serialized
      }
      if (picking !== lastPicking) {
        post.current?.({ desk: "mode", picking })
        lastPicking = picking
      }
    }

    load.current = () => {
      reset()
      challenge = Array.from(crypto.getRandomValues(new Uint8Array(16)),
        (byte) => byte.toString(16).padStart(2, "0")).join("")
      const probe = { desk: "frame-probe", challenge } satisfies FrameProbe
      iframe.current?.contentWindow?.postMessage(probe, "*")
    }

    async function establish(binding: FrameBinding, replySignal: string) {
      const request = new AbortController()
      const candidate = { binding, request }
      pending = candidate
      try {
        const response = await fetch(url, {
          method: "POST",
          credentials: "omit",
          redirect: "error",
          body: JSON.stringify(binding),
          signal: request.signal,
        })
        if (pending !== candidate) return
        if (response.status === 400) return
        if (response.status !== 204) throw new Error(await failureReason(response))
        active = { ...binding, replySignal }
        challenge = undefined
        const viewport = buffered?.token === binding.token ? buffered.status : undefined
        buffered = undefined
        current()?.onStatus({ page: binding.path, viewport })
        sync.current?.()
      } catch (error) {
        // Navigation aborts and superseded requests stay silent; the current failure reaches the user.
        if (pending === candidate) {
          toast.add({
            title: "A HTML keret ellenőrzése nem sikerült",
            description: error instanceof Error ? error.message : String(error),
            type: "error",
          })
        }
      } finally {
        if (pending === candidate) pending = undefined
      }
    }

    function receive(event: MessageEvent<unknown>) {
      if (!fromFrame(event, iframe.current?.contentWindow)) return
      const token = frameToken(event.data)
      if (token === undefined || retired.has(token)) return
      const settings = current()
      if (!settings) return
      if (challenge !== undefined && token === challenge && !pending) {
        const binding = frameReady(event.data, challenge)
        if (binding && !retired.has(binding.token) && matchesPage(binding, settings)) {
          void establish(binding, challenge)
        }
        return
      }
      const message = parseFrameMessage(event.data, active?.token ?? token)
      if (!message) return
      if (!active) {
        if (message.desk === "status" && (!pending || token === pending.binding.token)) {
          buffered = { token, status: message }
        }
        return
      }
      switch (message.desk) {
        case "status":
          settings.onStatus({ page: active.path, viewport: message })
          break
        case "draft": {
          if (settings.picking && settings.onDraft(message, active.path)) {
            // A marks reply restores the frame overlay, so defer it until the screenshot settles.
            lastMarks = undefined
            break
          }
          const reply = marksMessage(settings, active.path, settings.picking ? message : settings.draft)
          post.current?.(reply)
          lastMarks = JSON.stringify(reply)
          break
        }
        case "draft-cancel":
          if (settings.picking) settings.onCancel()
          break
      }
    }

    window.addEventListener("message", receive)
    return () => {
      pending?.request.abort()
      pending = undefined
      window.removeEventListener("message", receive)
      load.current = undefined
      post.current = undefined
      sync.current = undefined
    }
  }, [src, enabled])

  // Sync during the commit before another frame message can advance the reply cache.
  useLayoutEffect(() => { sync.current?.() }, [settings])
  return { iframe, load, post }
}
