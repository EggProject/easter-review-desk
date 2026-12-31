import type { BrowserContext, Page } from "@playwright/test"

export const fixtureFields = ["page", "note", "option", "side"] as const
export type Sample = { path: string, text: string, field?: typeof fixtureFields[number] }
type Collection = { current: Sample[], history: Sample[] }

declare global {
  interface Window {
    reviewDeskTextSamples?: () => Collection
  }
}

// This runs in the document before the application, also on standalone CDP targets.
function watch() {
  if (window !== window.top || window.reviewDeskTextSamples) return

  const attributes = [
    "aria-label", "aria-description", "aria-placeholder", "aria-roledescription",
    "aria-valuetext", "title", "placeholder", "alt",
  ]
  const buttonTypes = new Set(["button", "submit", "reset", "image"])
  const excluded = "script, style, template"
  // The host can have an accessible name even when its contents belong to the review.
  const media = "iframe, audio, video, canvas, object, embed"
  const history: Sample[] = []
  const observed = new WeakSet<Node>()
  const observer = new MutationObserver(record)
  function subscribe(root: Document | ShadowRoot) {
    if (observed.has(root)) return
    observed.add(root)
    observer.observe(root, {
      childList: true, subtree: true, characterData: true, characterDataOldValue: true,
      attributes: true, attributeOldValue: true, attributeFilter: [...attributes, "value", "type"],
    })
  }

  function path(node: Node): string {
    if (node instanceof Document) return "document"
    if (node instanceof ShadowRoot) return path(node.host) + "/#shadow-root"
    const parent = node.parentNode
    const base = parent ? path(parent) : "detached"
    let index = 1
    for (let sibling = node.previousSibling; sibling; sibling = sibling.previousSibling) {
      if (sibling.nodeName === node.nodeName) index++
    }
    const name = node instanceof Element ? node.localName : node.nodeName
    return base + "/" + name + "[" + String(index) + "]"
  }

  // A review can contain the very same words as a control in the other language.
  // Identify the field by structure, independently of the displayed text.
  function fixtureField(element: Element, attribute?: string): Sample["field"] {
    if (attribute === "alt") {
      if (element.matches("[data-batch-list] img, [data-frame-id] img")) return "page"
      if (element.matches('img[data-testid="image-shot"]')) return "side"
    }
    if (attribute === "aria-label") {
      if (element.matches("[data-batch-list] button, [data-frame-id] img ~ button")) return "page"
      if (element.matches('[data-testid="image-shot-frame"] button')) return "side"
    }
    if (attribute) return
    if (element.matches('[data-batch-list] [data-slot="card-title"], [data-frame-id] h2')) return "page"
    if (element.matches('[role="listitem"] button > span > span.wrap-anywhere, [data-slot="tooltip-content"]')) return "note"
    if (element.matches('[role="radiogroup"] [data-slot="field-label"], [role="group"] > [data-slot="item"] [data-slot="item-title"]')) return "option"
    if (element.matches("[data-side] > p")) return "side"
  }

  function add(output: Sample[], node: Node, value: string | null, attribute?: string, parent?: Node) {
    const text = value?.trim()
    if (!text) return
    const location = node instanceof HTMLTitleElement && !attribute ? "document.title" : path(node)
    const element = node instanceof Element ? node : node.parentElement ?? parent
    const field = element instanceof Element ? fixtureField(element, attribute) : undefined
    output.push({ path: attribute ? location + "/@" + attribute : location, text, ...(field && { field }) })
  }

  function read(root: Node, output: Sample[], parent?: Node) {
    function visit(node: Node) {
      if (node instanceof Text) {
        const container = node.parentNode ?? parent
        if (container instanceof HTMLTitleElement) {
          if (output === history) add(output, container, node.data)
        } else {
          add(output, node, node.data, undefined, container)
        }
      }
      if (!(node instanceof Element)) return
      for (const name of attributes) {
        add(output, node, node.getAttribute(name), name)
      }
      if (node instanceof HTMLInputElement && buttonTypes.has(node.type)) add(output, node, node.value, "value")
      if (node.shadowRoot) {
        subscribe(node.shadowRoot)
        read(node.shadowRoot, output)
      }
    }

    if (root instanceof Element && root.matches(excluded)) return
    visit(root)
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node instanceof Element && node.matches(excluded)) return NodeFilter.FILTER_REJECT
        return node.parentElement?.matches(media) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
      },
    })
    for (let node = walker.nextNode(); node; node = walker.nextNode()) visit(node)
  }

  // The final DOM alone cannot reveal an overwritten label or a transient portal.
  function record(changes: MutationRecord[]) {
    for (const change of changes) {
      const { target, attributeName, oldValue } = change
      const element = target instanceof Element ? target : target.parentElement
      const container = change.type === "attributes" ? element?.parentElement : element
      if (element?.closest(excluded) || container?.closest(media)) continue
      if (change.type === "attributes" && target instanceof Element && attributeName) {
        if (attributeName === "type" || attributeName === "value") {
          if (!(target instanceof HTMLInputElement)) continue
          if (!buttonTypes.has(target.type) && !(attributeName === "type" && buttonTypes.has(oldValue ?? ""))) continue
          if (attributeName === "value") add(history, target, oldValue, attributeName)
          add(history, target, target.value, "value")
        } else {
          add(history, target, oldValue, attributeName)
          add(history, target, target.getAttribute(attributeName), attributeName)
        }
      } else if (change.type === "characterData" && target instanceof Text) {
        add(history, element instanceof HTMLTitleElement ? element : target, oldValue)
        read(target, history)
      } else if (change.type === "childList") {
        for (const node of change.removedNodes) read(node, history, target)
        for (const node of change.addedNodes) read(node, history, target)
      }
    }
  }

  subscribe(document)
  // Attaching a root to an existing host produces no childList mutation.
  const attach = Reflect.get(Element.prototype, "attachShadow")
  Element.prototype.attachShadow = function (options) {
    const root = attach.call(this, options)
    if (root.mode === "open") subscribe(root)
    return root
  }
  read(document, history)
  window.reviewDeskTextSamples = () => {
    record(observer.takeRecords())
    const current: Sample[] = []
    read(document, current)
    if (document.title.trim()) current.push({ path: "document.title", text: document.title.trim() })
    return { current, history: history.splice(0) }
  }
}

function collectSamples(): Collection {
  if (!window.reviewDeskTextSamples) throw new Error("Missing Review Desk text observer")
  return window.reviewDeskTextSamples()
}

export const watchScript = "(" + watch.toString() + ")()"
export const collectScript = "(" + collectSamples.toString() + ")()"

export async function observe(page: Page | BrowserContext): Promise<void> {
  await page.addInitScript(watchScript)
}

export async function collect(page: Page): Promise<Collection> {
  return page.evaluate<Collection>(collectScript)
}
