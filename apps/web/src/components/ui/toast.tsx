import { Button } from "@/components/ui/button"
import { config } from "@/config"
import { cn } from "cn"
import { CircleCheckIcon, InfoIcon, OctagonXIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { useEffect, useRef, type ReactNode } from "react"
import { toast as sonner, Toaster as Sonner } from "sonner"

const appearances = {
  error: {
    label: "Hiba",
    icon: <OctagonXIcon className="text-destructive" aria-hidden="true" />,
    panel: "border-danger/50 bg-danger-bg text-danger-fg",
  },
  success: {
    label: "Siker",
    icon: <CircleCheckIcon aria-hidden="true" />,
    panel: "border-success/50 bg-success-bg text-success-fg",
  },
  warning: {
    label: "Figyelmeztetés",
    icon: <TriangleAlertIcon aria-hidden="true" />,
    panel: "border-warning/50 bg-warning-bg text-warning-fg",
  },
  info: {
    label: "Értesítés",
    icon: <InfoIcon aria-hidden="true" />,
    panel: "border-border text-popover-foreground",
  },
}

interface ToastOptions {
  type?: keyof typeof appearances
  title: string
  description?: string
  actionProps?: { children: string; onClick: () => void }
}

export const toast = {
  add({ type = "info", title, description, actionProps }: ToastOptions) {
    const { label, icon, panel } = appearances[type]
    return sonner.custom((id) => (
      <div
        data-slot="toast"
        data-type={type}
        role="group"
        aria-label={label}
        className="rounded-xl bg-popover font-sans text-sm shadow-lg"
      >
        <div
          data-slot="toast-content"
          className={cn("flex items-start gap-3 rounded-xl border p-4", panel)}
        >
          <span data-slot="toast-icon" className="shrink-0 [&_svg]:size-5">
            {icon}
          </span>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1 wrap-anywhere">
            <div data-slot="toast-title" className="font-semibold text-pretty">{title}</div>
            {description ? (
              <div data-slot="toast-description" className="text-popover-foreground">{description}</div>
            ) : null}
            {actionProps ? (
              <Button data-slot="toast-action" className="mt-2" size="sm" {...actionProps} />
            ) : null}
          </div>
          <Button
            data-slot="toast-close"
            aria-label="Close toast"
            className="-m-1"
            variant="ghost"
            size="icon-sm"
            onClick={() => sonner.dismiss(id)}
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      </div>
    ))
  },
}

export function Toaster({ children }: { children: ReactNode }) {
  const region = useRef<HTMLElement>(null)

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      // Sonner focuses the list but leaves the browser's own shortcut active.
      if (event.code === config.keys.notifications && region.current?.childElementCount) event.preventDefault()
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return
      if (!(event.target instanceof Element) || !region.current?.contains(event.target)) return
      const item = event.target.closest("[data-sonner-toast]")
      const close = item?.querySelector<HTMLButtonElement>('[data-slot="toast-close"]')
      if (!close) return
      event.preventDefault()
      close.click()
    }
    document.addEventListener("keydown", handleKey)
    return () => document.removeEventListener("keydown", handleKey)
  }, [])

  return (
    <>
      {children}
      <Sonner
        ref={region}
        hotkey={[config.keys.notifications]}
        containerAriaLabel="Értesítések"
        toastOptions={{ className: "w-full data-[expanded=false]:data-[front=false]:overflow-clip" }}
      />
    </>
  )
}
