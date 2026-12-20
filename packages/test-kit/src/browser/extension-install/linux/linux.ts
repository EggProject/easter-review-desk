import { spawn } from "node:child_process"
import { once } from "node:events"
import { installation } from "../settings.ts"

async function runDesktop(signal: AbortSignal, script: string, argument: string) {
  signal.throwIfAborted()
  // Keep xdotool in the helper's process group so cancellation also stops a pending search.
  const { python, commandFlag, desktop: index, nameLine } = installation.linux
  const args = [commandFlag, desktop + script, argument, String(index), String(nameLine)]
  const child = spawn(python, args, { detached: true, stdio: "inherit" })
  const stop = () => {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try {
        process.kill(-child.pid, "SIGTERM")
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) throw error
      }
    }
  }
  signal.addEventListener("abort", stop, { once: true })
  try {
    await once(child, "exit")
    signal.throwIfAborted()
    if (child.exitCode !== 0) throw new Error("Linux desktop helper failed: " + String(child.signalCode ?? child.exitCode))
  } finally {
    signal.removeEventListener("abort", stop)
  }
}

const desktop = `
import pyatspi as ax, re, sys
from gi.repository import GLib

root = ax.Registry.getDesktop(int(sys.argv[2]))
name_line = int(sys.argv[3])
# AT-SPI can dispatch events during a synchronous accessibility query.
changed = False
def invalidate(event):
    global changed
    changed = True

ax.Registry.registerEventListener(invalidate, "object", "window")

# Only read-only observations run here. A missing remote object invalidates
# the whole sample, including any controls already found in that sample.
class Incomplete(Exception):
    pass

def wait(description, observe):
    global changed
    context = GLib.MainContext.default()
    print("Waiting for", description, flush=True)
    while True:
        while context.pending():
            context.iteration(False)
        changed = False
        try:
            result = observe()
        except Incomplete:
            pass
        except GLib.Error as error:
            if not (error.domain == "atspi_error" and error.code == 1 and re.fullmatch(
                    r'Method "[^"]+" with signature "[^"]*" on interface "[^"]+" '
                    r'could not be processed as object /org/a11y/atspi/accessible/[0-9]+ does not exist',
                    error.message.strip())):
                raise
        else:
            if result:
                return result
        if not changed:
            context.iteration(True)

def has(node, state):
    states = node.getState()
    if states is None or states.contains(ax.STATE_DEFUNCT):
        raise Incomplete("Unavailable accessible state")
    return states.contains(state)

def name_of(node):
    name = node.name
    if name is None:
        raise Incomplete("Unavailable accessible name")
    return name

def role_of(node):
    role = node.getRole()
    if role in (None, ax.ROLE_INVALID):
        raise Incomplete("Unavailable accessible role")
    return role

def children(node):
    count = node.childCount
    if count < 0:
        raise Incomplete("Unavailable child count")
    for index in range(count):
        child = node.get_child_at_index(index)
        if child is None:
            raise Incomplete(f"Unavailable child at index {index}")
        yield child
    if node.childCount != count:
        raise Incomplete("Children changed during traversal")

def descendants(node, stop=()):
    for child in children(node):
        role = role_of(child)
        yield child
        if role not in stop:
            yield from descendants(child, stop)

def unique(matches, description):
    found = list(matches)
    if len(found) > 1:
        raise RuntimeError("Ambiguous " + description)
    return found[0] if found else None

def identity(node):
    if node.app is None or not node.app.bus_name or not node.path:
        raise RuntimeError("Missing accessible identity")
    return node.app.bus_name, node.path

def action_for(node):
    action = node.queryAction()
    if action.nActions < 1:
        raise RuntimeError("No accessible action")
    return action
`

export function desktopClick(label: string, signal: AbortSignal) {
  return runDesktop(signal, `
label = sys.argv[1]
review = "Review Desk"
close = "Close side panel"
note = "Megjegyzés"
drawing = "Jelölés rajzolása"
buttons = (ax.ROLE_PUSH_BUTTON, ax.ROLE_TOGGLE_BUTTON)
native = (ax.ROLE_DOCUMENT_WEB,)

def chrome_frame():
    root.clearCache()
    return unique((n for n in descendants(root, (*native, ax.ROLE_FRAME))
        if role_of(n) == ax.ROLE_FRAME and "Chrome" in name_of(n) and has(n, ax.STATE_ACTIVE)),
        "active Chrome window")

window_id = wait("Active Chrome window", lambda: identity(n) if (n := chrome_frame()) else None)

def enabled(n):
    return has(n, ax.STATE_SHOWING) and has(n, ax.STATE_ENABLED)

def named(n, name):
    return name_of(n).splitlines()[name_line:name_line + 1] == [name] and has(n, ax.STATE_SHOWING)

def eligible(n, name):
    return named(n, name) and has(n, ax.STATE_ENABLED)

def toolbar(tree):
    return unique((n for bar in tree if role_of(bar) == ax.ROLE_TOOL_BAR
        and has(bar, ax.STATE_SHOWING) for n in descendants(bar, native)
        if role_of(n) in buttons and eligible(n, review)), "Review Desk toolbar action")

def review_header(tree):
    title = unique((n for n in tree if role_of(n) == ax.ROLE_STATIC
        and name_of(n) == review and has(n, ax.STATE_SHOWING)), "Review Desk title")
    if title is None:
        return None
    header = title.parent
    container = header.parent if header is not None else None
    if container is None:
        raise Incomplete("Detached Review Desk title")
    button = unique((n for n in children(header) if role_of(n) in buttons and eligible(n, close)), close)
    if button is None:
        raise Incomplete("Review Desk header without enabled close button")
    return container, button

def review_panel(header):
    container, button = header
    docs = visible_documents(descendants(container, native))
    doc = unique(docs, "Review Desk document")
    if doc is None:
        return None
    attributes = doc.queryDocument()
    uri = attributes.getAttributeValue("URI")
    title = attributes.getAttributeValue("Title")
    # Chrome publishes the native header before populating both attributes.
    if uri is None or title not in ("", review) or (uri != "" and not re.fullmatch(
            "chrome-extension://[^/]+/sidepanel[.]html", uri)):
        return None
    return doc, button

def control(nodes, name):
    return unique((n for n in nodes if (has(n, ax.STATE_EDITABLE) if name == note
        else role_of(n) in buttons) and eligible(n, name)), name)

def visible_documents(tree):
    return [n for n in tree if role_of(n) == ax.ROLE_DOCUMENT_WEB and has(n, ax.STATE_SHOWING)]

def observe(verify=False):
    window = chrome_frame()
    if window is None or identity(window) != window_id:
        return None
    tree = list(descendants(window, native))
    header = review_header(tree)
    if label == close and verify:
        if header or any(role_of(n) in buttons and named(n, close) for n in tree):
            return False
        docs = visible_documents(tree)
        bar = toolbar(tree)
        return (len(docs) == 1 and identity(docs[0]) == context_id
            and all(identity(n) != target_id or not has(n, ax.STATE_SHOWING) for n in tree)
            and bar is not None and enabled(bar))
    if label == review and not verify:
        bar = toolbar(tree)
        if bar is None:
            return None
        if header:
            return (None, None, None) if enabled(bar) else None
        # A document can outlive its header during a transition.
        docs = visible_documents(tree)
        if not docs:
            return None
        for n in docs:
            uri = n.queryDocument().getAttributeValue("URI")
            if not uri or re.fullmatch("chrome-extension://[^/]+/sidepanel[.]html", uri):
                return None
        if enabled(bar):
            return action_for(bar), None, None
        return None
    panel = header and review_panel(header)
    if not panel:
        return None
    if label == review:
        return True
    doc, button = panel
    if label == close:
        # Closure must leave the original page as the only showing document.
        pages = [n for n in visible_documents(tree) if identity(n) != identity(doc)]
        if len(pages) == 1 and enabled(button):
            return action_for(button), identity(pages[0]), identity(button)
        return None
    nodes = list(descendants(doc))
    if verify and identity(doc) != context_id:
        return False
    if verify and label == "Beküldés":
        # Check the draft identity in the live document without polling a dead proxy.
        return (all(identity(n) != target_id or (has(n, ax.STATE_ENABLED)
                and not has(n, ax.STATE_SHOWING)) for n in nodes)
            and any(name_of(n) == "Beküldve" and has(n, ax.STATE_SHOWING) for n in nodes))
    node = control(nodes, label)
    if node is None:
        return None
    if verify:
        return identity(node) == target_id and has(node, ax.STATE_FOCUSED if label == note else ax.STATE_PRESSED)
    target = control(nodes, note) if label == "Beküldés" else node
    if target is None or not enabled(node):
        return None
    if label == drawing and has(node, ax.STATE_PRESSED):
        return None, identity(doc), identity(node)
    interface = node.queryComponent() if label == note else action_for(node)
    return interface, identity(doc), identity(target)

interface, context_id, target_id = wait("Enabled " + label, observe)
if interface is not None:
    if label == note:
        if not interface.grabFocus():
            raise RuntimeError("Cannot focus " + label)
    elif not interface.doAction(0):
        raise RuntimeError("Cannot activate " + label)
wait("Result of " + label, lambda: observe(True))
`, label)
}

export function chooseLinuxFolder(folder: string, signal: AbortSignal) {
  return runDesktop(signal, `
import ctypes as c, subprocess
from pathlib import Path

folder = str(Path(sys.argv[1]).absolute())
title = "Select the extension directory"

def xdo(*args):
    return subprocess.check_output(["xdotool", *args], text=True).strip()

window, = xdo("search", "--sync", "--onlyvisible", "--name", title).splitlines()
pid = int(xdo("getwindowpid", window))

def focused():
    return xdo("getwindowfocus") == window

xdo("windowfocus", "--sync", window)
wait("X11 chooser focus", focused)

# Chrome's ATK root need not enumerate GTK's transient window. Follow focus
# from inside the named X11 window to the native chooser instead.
sources = []
def remember_focus(event):
    if event.detail1:
        sources.append(event.source)

def focused_chooser():
    for source in reversed(sources):
        if source is None:
            raise Incomplete("Unavailable focus source")
        if source.get_process_id() != pid:
            continue
        source.clearCache()
        node = source.parent
        seen = set()
        while node is not None:
            if identity(node) in seen:
                raise RuntimeError("Cyclic chooser ancestry")
            seen.add(identity(node))
            if role_of(node) in (ax.ROLE_FILE_CHOOSER, ax.ROLE_DIALOG):
                if focused() and has(node, ax.STATE_SHOWING):
                    return node
                break
            node = node.parent

ax.Registry.registerEventListener(remember_focus, "object:state-changed:focused")
xdo("key", "Tab")
dialog = wait("GTK chooser owning keyboard focus", focused_chooser)
ax.Registry.deregisterEventListener(remember_focus, "object:state-changed:focused")

def find(predicate):
    return unique((n for n in descendants(dialog) if predicate(n)), predicate.__name__)

def ancestry(node):
    parents = []
    while node != dialog:
        node = node.parent
        if node is None or node in parents:
            raise Incomplete("Detached chooser control")
        parents.append(node)
    return parents

# Dialog action buttons are outside the chooser's key binding propagation chain.
def selected_place(n):
    return (role_of(n) == ax.ROLE_LIST_ITEM and has(n, ax.STATE_SELECTED)
        and has(n, ax.STATE_SHOWING) and has(n, ax.STATE_ENABLED) and has(n, ax.STATE_FOCUSABLE)
        and any(name_of(p) == "Places" for p in ancestry(n)))

def place_name(row):
    return name_of(row) or " ".join(name_of(n) for n in descendants(row) if role_of(n) == ax.ROLE_LABEL)

def prepare_place():
    dialog.clearCache()
    place = find(selected_place)
    if place is not None and focused():
        return (identity(place), place_name(place),
            None if has(place, ax.STATE_FOCUSED) else place.queryComponent())

def place_focused():
    dialog.clearCache()
    place = find(selected_place)
    return (place is not None and identity(place) == place_id and place_name(place) == initial_place
        and has(place, ax.STATE_FOCUSED) and focused())

def is_location(n):
    return (role_of(n) == ax.ROLE_TEXT and has(n, ax.STATE_ENABLED)
        and has(n, ax.STATE_EDITABLE) and has(n, ax.STATE_SHOWING) and has(n, ax.STATE_FOCUSED)
        and any(name_of(p) == "Location Layer" for p in ancestry(n)))

def location():
    dialog.clearCache()
    return find(is_location)

# X11 GetWindowAttributes distinguishes unmapping, destruction and query errors.
xcb = c.CDLL("libxcb.so.1")
xcb.xcb_connect.restype = c.c_void_p
connection = c.c_void_p(xcb.xcb_connect(None, None))
if not connection or xcb.xcb_connection_has_error(connection):
    raise RuntimeError("Cannot observe X11 chooser")
reply = xcb.xcb_get_window_attributes_reply
reply.restype = c.c_void_p
free = c.CDLL(None).free
free.argtypes = [c.c_void_p]
free.restype = None

def map_state():
    error = c.c_void_p()
    cookie = xcb.xcb_get_window_attributes(connection, int(window))
    data = reply(connection, cookie, c.byref(error))
    try:
        if error:
            code = c.string_at(error, 2)[1]
            if code == 3:  # BadWindow
                return "destroyed"
            raise RuntimeError(f"X11 GetWindowAttributes error {code}")
        if not data:
            raise RuntimeError("No X11 GetWindowAttributes reply")
        # map_state is byte 26 in xcb_get_window_attributes_reply_t.
        return ("unmapped", "unviewable", "viewable")[c.string_at(data, 27)[26]]
    finally:
        free(data)
        free(error)

def directories():
    # GtkPathBar stores the leaf first. Require every component through root.
    for n in descendants(dialog):
        if (role_of(n) != ax.ROLE_TOGGLE_BUTTON or not has(n, ax.STATE_SHOWING)
                or not has(n, ax.STATE_CHECKED)
                or not any(name_of(p) == "PathBar Layer" for p in ancestry(n))):
            continue
        parent = n.parent
        if parent is None:
            raise Incomplete("Detached path bar")
        buttons = [b for b in children(parent) if role_of(b) == ax.ROLE_TOGGLE_BUTTON]
        if n not in buttons:
            raise Incomplete("Path bar changed")
        parts = [name_of(b) for b in buttons[buttons.index(n):]]
        if parts[-1] == "File System Root" and all(
                part not in ("", ".", "..") and "/" not in part for part in parts[:-1]):
            yield str(Path("/", *reversed(parts[:-1])))

def directory():
    return unique(directories(), "chooser directory")

def browsing():
    dialog.clearCache()
    if not focused() or find(enabled_open) is None:
        return None
    row = find(selected_place)
    if row is not None and place_name(row) == "Home":
        return str(Path.home())
    return directory()

def shortcut_focus():
    dialog.clearCache()
    return find(lambda n: has(n, ax.STATE_FOCUSED)
        and has(n, ax.STATE_SHOWING) and has(n, ax.STATE_ENABLED)
        and any(role_of(p) == ax.ROLE_FILE_CHOOSER and name_of(p) == "File Chooser Widget"
            for p in ancestry(n)))

def enabled_open(n):
    return (role_of(n) == ax.ROLE_PUSH_BUTTON and name_of(n) == "Open"
        and has(n, ax.STATE_ENABLED) and has(n, ax.STATE_SENSITIVE) and has(n, ax.STATE_SHOWING))

place_id, initial_place, component = wait("Selected chooser place", prepare_place)
if component is not None and not component.grabFocus():
    raise RuntimeError("Cannot focus selected chooser place")
wait("Keyboard focus inside Places", place_focused)
if initial_place == "Recent":
    xdo("key", "alt+Home")
wait("Browsing directory with enabled Open", browsing)

def restore_focus():
    if shortcut_focus() and focused():
        return (None,)
    place = prepare_place()
    if place:
        return (place[2],)

component, = wait("Current chooser place", restore_focus)
if component is not None and not component.grabFocus():
    raise RuntimeError("Cannot restore chooser shortcut focus")

start = wait("Directory with chooser shortcut focus", lambda: shortcut_focus() and browsing())
xdo("key", "ctrl+l")

def prepare_entry():
    entry = location()
    if entry is not None and focused():
        text = entry.queryText().getText(0, -1)
        if text is not None:
            return identity(entry), text, entry.queryEditableText()

entry_id, initial, editable = wait("Focused location field", prepare_entry)
if initial != folder and not editable.setTextContents(folder):
    raise RuntimeError("Cannot set location " + folder)

def verified_entry():
    entry = location()
    return (entry is not None and identity(entry) == entry_id and entry.queryText().getText(0, -1) == folder
        and find(enabled_open) is not None and is_location(entry) and focused()
        and map_state() == "viewable" and xdo("getwindowpid", window) == str(pid))

chrome_ids = xdo("search", "--all", "--onlyvisible", "--pid", str(pid), "--name", "Chrome").splitlines()
if len(chrome_ids) != 1 or chrome_ids[0] == window or xdo("getwindowpid", chrome_ids[0]) != str(pid):
    raise RuntimeError("Cannot identify unique Chrome window for chooser PID")
chrome = chrome_ids[0]
if map_state() != "viewable" or xdo("getwindowpid", window) != str(pid):
    raise RuntimeError("Lost chooser window before Return")
wait("Verified location and enabled Open", verified_entry)
xdo("key", "Return")

def owns_focus(xid):
    return (xdo("getactivewindow") == xid and xdo("getwindowfocus") == xid
        and xdo("getwindowpid", xid) == str(pid))

def confirmation_button():
    dialog.clearCache()
    if directory() != folder:
        return None
    if any(role_of(n) in (ax.ROLE_DIALOG, ax.ROLE_ALERT, ax.ROLE_STATUS_BAR, ax.ROLE_INFO_BAR)
            and has(n, ax.STATE_SHOWING) for n in descendants(dialog)):
        return None
    button = find(enabled_open)
    if button is not None and owns_focus(window) and enabled_open(button):
        return action_for(button)

already_selected = initial == folder or start == folder

def chooser_result():
    state = map_state()
    if state in ("destroyed", "unmapped"):
        return ("closed",) if owns_focus(chrome) else None
    if state == "viewable" and not already_selected:
        action = confirmation_button()
        if action is not None:
            return ("confirm", action)

result = wait(f"Chooser {window} closure or verified directory {folder}", chooser_result)
if result[0] == "confirm":
    if not result[1].doAction(0):
        raise RuntimeError("Cannot confirm selected directory")
    wait(f"Chooser {window} closed and Chrome {chrome} focused",
        lambda: map_state() in ("destroyed", "unmapped") and owns_focus(chrome))
`, folder)
}
