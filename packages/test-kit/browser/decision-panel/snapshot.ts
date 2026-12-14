// Turns the state the real server keeps for the fixture items into the snapshot the fixture page
// reads. The page decodes it with the contract schema, so a shape that drifts fails in the browser.

import { ISSUE, type FixtureItem } from "./fixture-data.ts"

export interface StoredPicture {
  readonly path: string
  readonly measuredWidth: number
  readonly height: number
}

export interface StoredRound {
  readonly n: number
  readonly at: string
  readonly summary: string
  readonly outcome?: string
  readonly note?: string
}

export interface StoredText {
  readonly label: string
  readonly text: string
}

export interface StoredOption {
  readonly id: string
  readonly label: string
  readonly description: string
  readonly recommended: boolean
  readonly image?: { readonly path: string; readonly width: number; readonly commit: string }
}

export interface StoredState {
  readonly id: string
  readonly status: string
  readonly kind: string
  readonly title: string
  readonly question: string
  readonly issueKey: string
  readonly sessionId: string
  readonly page: string
  readonly tags: ReadonlyArray<string>
  readonly options: ReadonlyArray<StoredOption>
  readonly before?: StoredText
  readonly after?: StoredText
  readonly rounds: ReadonlyArray<StoredRound>
  readonly decisions: ReadonlyArray<unknown>
  readonly media: { readonly pictures: ReadonlyArray<StoredPicture> }
}

export interface SnapshotEntry {
  readonly item: FixtureItem
  readonly state: StoredState
  readonly comments: ReadonlyArray<unknown>
}

function readField(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null) throw new Error(`not an object while reading ${name}`)
  const entry = Object.entries(value).find(([key]) => key === name)
  if (entry === undefined) throw new Error(`missing field: ${name}`)
  return entry[1]
}

function hasField(value: unknown, name: string): boolean {
  if (typeof value !== "object" || value === null) throw new Error(`not an object while reading ${name}`)
  return Object.entries(value).some(([key]) => key === name)
}

function readString(value: unknown, name: string): string {
  const field = readField(value, name)
  if (typeof field !== "string") throw new Error(`field is not a string: ${name}`)
  return field
}

function readNumber(value: unknown, name: string): number {
  const field = readField(value, name)
  if (typeof field !== "number") throw new Error(`field is not a number: ${name}`)
  return field
}

function readBoolean(value: unknown, name: string): boolean {
  const field = readField(value, name)
  if (typeof field !== "boolean") throw new Error(`field is not a boolean: ${name}`)
  return field
}

function readArray(value: unknown, name: string): ReadonlyArray<unknown> {
  const field = readField(value, name)
  if (!Array.isArray(field)) throw new Error(`field is not an array: ${name}`)
  return field
}

function readOptionalString(value: unknown, name: string): string | undefined {
  return hasField(value, name) ? readString(value, name) : undefined
}

function readPicture(value: unknown): StoredPicture {
  return {
    path: readString(value, "path"),
    measuredWidth: readNumber(value, "measuredWidth"),
    height: readNumber(value, "height"),
  }
}

function readRound(value: unknown): StoredRound {
  const outcome = readOptionalString(value, "outcome")
  const note = readOptionalString(value, "note")
  return {
    n: readNumber(value, "n"),
    at: readString(value, "at"),
    summary: readString(value, "summary"),
    ...(outcome === undefined ? {} : { outcome }),
    ...(note === undefined ? {} : { note }),
  }
}

function readOption(value: unknown): StoredOption {
  const image = hasField(value, "image") ? readField(value, "image") : undefined
  return {
    id: readString(value, "id"),
    label: readString(value, "label"),
    description: readString(value, "description"),
    recommended: readBoolean(value, "recommended"),
    ...(image === undefined
      ? {}
      : {
          image: {
            path: readString(image, "path"),
            width: readNumber(image, "width"),
            commit: readString(image, "commit"),
          },
        }),
  }
}

function readSideText(value: unknown): StoredText {
  return { label: readString(value, "label"), text: readString(value, "text") }
}

export function readStoredState(value: unknown): StoredState {
  const media = readField(value, "media")
  const before = hasField(value, "before") ? readSideText(readField(value, "before")) : undefined
  const after = hasField(value, "after") ? readSideText(readField(value, "after")) : undefined
  return {
    id: readString(value, "id"),
    status: readString(value, "status"),
    kind: readString(value, "kind"),
    title: readString(value, "title"),
    question: readString(value, "question"),
    issueKey: readString(value, "issueKey"),
    sessionId: readString(value, "sessionId"),
    page: readString(value, "page"),
    tags: readArray(value, "tags").map((tag) => {
      if (typeof tag !== "string") throw new Error("a tag is not a string")
      return tag
    }),
    options: hasField(value, "options") ? readArray(value, "options").map(readOption) : [],
    ...(before === undefined ? {} : { before }),
    ...(after === undefined ? {} : { after }),
    rounds: readArray(value, "rounds").map(readRound),
    decisions: readArray(value, "decisions"),
    media: { pictures: readArray(media, "pictures").map(readPicture) },
  }
}

function roundShape(round: StoredRound): unknown {
  return {
    n: round.n,
    at: round.at,
    summary: round.summary,
    ...(round.outcome === undefined ? {} : { outcome: round.outcome }),
    ...(round.note === undefined ? {} : { note: round.note }),
  }
}

function optionShape(entry: SnapshotEntry, option: StoredOption): unknown {
  const image = option.image
  if (image === undefined) throw new Error(`the fixture option has no picture: ${option.id}`)
  const measured = entry.state.media.pictures.find((picture) => picture.path === image.path)
  if (measured === undefined) throw new Error(`no measured picture: ${image.path}`)
  return {
    id: option.id,
    label: option.label,
    description: option.description,
    recommended: option.recommended,
    shot: {
      id: `${option.id}-kep`,
      src: image.path,
      width: image.width,
      measuredWidth: measured.measuredWidth,
      height: measured.height,
      capturedAt: entry.item.createdAt,
      commit: image.commit,
    },
  }
}

function decisionIdOf(state: StoredState): string | undefined {
  if (state.status === "waiting-user") return undefined
  const last = state.decisions.at(-1)
  return last === undefined ? undefined : readString(last, "id")
}

function reviewShape(entry: SnapshotEntry): unknown {
  const { state, item } = entry
  const decisionId = decisionIdOf(state)
  const base = {
    id: state.id,
    title: state.title,
    question: state.question,
    issueKey: state.issueKey,
    sessionId: state.sessionId,
    page: state.page,
    tags: [...state.tags],
    status: state.status,
    createdAt: item.createdAt,
    rounds: state.rounds.map(roundShape),
    options: [],
    markers: [],
    comments: [...entry.comments],
    ...(decisionId === undefined ? {} : { decisionId }),
  }
  if (state.kind === "variants")
    return { ...base, kind: "variants", options: state.options.map((option) => optionShape(entry, option)) }
  if (state.kind === "text") {
    if (state.before === undefined || state.after === undefined)
      throw new Error(`the text item has no before and after: ${item.name}`)
    return { ...base, kind: "text", before: state.before, after: state.after }
  }
  throw new Error(`unexpected fixture kind: ${state.kind}`)
}

export function snapshotFrom(entries: ReadonlyArray<SnapshotEntry>): unknown {
  return {
    reviews: entries.map(reviewShape),
    decisions: entries.flatMap((entry) => [...entry.state.decisions]),
    submissions: [],
    sessions: [],
    issues: [ISSUE],
  }
}
