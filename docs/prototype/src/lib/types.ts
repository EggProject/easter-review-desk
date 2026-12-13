// Domain model of the prototype. Every screen and the reducer are written against these shapes.

export type ReviewKind =
  | "before-after"
  | "spec-vs-result"
  | "reference-vs-ours"
  | "single"
  | "variants"
  | "text"
  | "video"
  | "batch"
  | "html"

export type ReviewStatus =
  "waiting-user" | "waiting-agent" | "decided" | "superseded"

export type Outcome = "accepted" | "accepted-with-changes" | "rejected"

export interface Session {
  id: string
  name: string
  role: "coordinator" | "worker"
}

export interface Issue {
  key: string
  title: string
}

/** One captured image of one page at one viewport width. */
export interface Shot {
  id: string
  /** Image URL. In the prototype this is a data URL made at runtime. */
  src: string
  /** Viewport width the sender says the capture has. */
  width: number
  /** Width measured from the image itself. A difference is shown as a warning. */
  measuredWidth: number
  height: number
  /** ISO time of the capture. */
  capturedAt: string
  /** Short id of the commit the capture was taken from. */
  commit: string
  /** True when the capture is older than the latest commit of the work it shows. */
  stale: boolean
}

export interface Side {
  id: "a" | "b"
  label: string
  shots: Shot[]
}

/** One HTML mockup or prototype as the sender gave it: the text files of its upload. */
export interface HtmlBundle {
  id: string
  /** "mockup" shows a look, "prototype" can be clicked through. A label only. */
  flavor: "mockup" | "prototype"
  /** Path of the page to show, a key of `files`. */
  entry: string
  /** Path to text content. */
  files: Record<string, string>
  /** Viewport widths the sender asks the person to try, ascending. */
  widths: number[]
}

export interface HtmlPane {
  id: "a" | "b"
  label: string
  bundle: HtmlBundle
}

/** The element of an HTML page that a mark is measured in. */
export interface HtmlAnchor {
  /** CSS selector of the element inside the page. */
  selector: string
  /** The start of the element's text when the mark was made, at most 200 characters. */
  text: string
}

/** A real screenshot of the visible part of the frame taken when the mark was made. x, y, w and h place the visible part as fractions; w and h are 0 when none is in view. */
export interface MarkPicture {
  src: string
  width: number
  height: number
  x: number
  y: number
  w: number
  h: number
}

/** The marked part of a text: character offsets in the side's text as the viewer shows it. */
export interface Passage {
  side: "before" | "after"
  start: number
  end: number
  quote: string
}

/** A numbered place somebody points at. x, y, w and h are fractions (0 to 1) of the picture, or of the anchor element's box when `anchor` is set. */
export type MarkColor = "red" | "blue" | "green" | "yellow" | "purple"

/** The outline drawn in the box of a picture or video mark. */
export type MarkShape = "rect" | "ellipse"

export interface Marker {
  id: string
  n: number
  author: "agent" | "user"
  color?: MarkColor
  /** Picture and video marks. A marker without a shape is a rectangle. */
  shape?: MarkShape
  x: number
  y: number
  w: number
  h: number
  note: string
  /** Image reviews: the side and the viewport width the marker belongs to. HTML reviews: the pane, and the width of the page when the mark was made. */
  sideId?: "a" | "b"
  width?: number
  /** Variant reviews: the option the marker belongs to. */
  optionId?: string
  /** Batch reviews: the frame the marker belongs to. */
  frameId?: string
  /** HTML pages: the element the rectangle is measured in. */
  anchor?: HtmlAnchor
  /** HTML pages: a real screenshot of the visible part of the frame taken when the mark was made. */
  picture?: MarkPicture
  /** Text reviews: the marked passage. The rectangle fields are then unused (0). */
  passage?: Passage
  /** Video reviews: position in seconds. The rectangle fields are 0 when no frame was drawn on the paused picture. */
  time?: number
}

/** One suggestion the agent put up for the person to accept. */
export interface Option {
  id: string
  label: string
  description: string
  recommended: boolean
  /** Variant reviews: the picture of this variant. */
  shot?: Shot
  /** Variant reviews: the HTML of this variant, in place of a picture. */
  bundle?: HtmlBundle
}

export interface Comment {
  id: string
  author: "agent" | "user"
  text: string
  /** ISO time. */
  at: string
}

/** One pass of the same review. The last round is the current one. */
export interface Round {
  n: number
  /** ISO time the round arrived. */
  at: string
  summary: string
  outcome?: Outcome
  note?: string
}

/** One picture of a batch review. */
export interface Frame {
  id: string
  page: string
  shot: Shot
  verdict?: "ok" | "change"
  note?: string
}

interface ReviewBase {
  id: string
  title: string
  question: string
  issueKey: string
  sessionId: string
  /** The page or component the review is about, for example "Termékkártya". */
  page: string
  tags: string[]
  status: ReviewStatus
  /** ISO time the current round arrived. */
  createdAt: string
  rounds: Round[]
  options: Option[]
  markers: Marker[]
  comments: Comment[]
  decisionId?: string
}

export interface ImageReview extends ReviewBase {
  kind: "before-after" | "spec-vs-result" | "reference-vs-ours" | "single"
  /** Two sides, or one side when kind is "single". */
  sides: Side[]
}

export interface VariantsReview extends ReviewBase {
  kind: "variants"
  /** The state today, shown next to the variants. The variants' pictures are on the options. */
  current?: Shot
}

export interface TextReview extends ReviewBase {
  kind: "text"
  before: { label: string; text: string }
  after: { label: string; text: string }
}

export interface VideoReview extends ReviewBase {
  kind: "video"
  src: string
  /** Seconds. */
  duration: number
}

export interface BatchReview extends ReviewBase {
  kind: "batch"
  frames: Frame[]
}

export interface HtmlReview extends ReviewBase {
  kind: "html"
  /** One pane, or two panes shown next to each other as the old and the new state. */
  panes: HtmlPane[]
}

export type Review =
  | ImageReview
  | VariantsReview
  | TextReview
  | VideoReview
  | BatchReview
  | HtmlReview

export interface Decision {
  /** The letter D, a hyphen and a four digit number, in the order the decisions were made. */
  id: string
  reviewId: string
  reviewTitle: string
  issueKey: string
  sessionId: string
  outcome: Outcome
  optionId?: string
  /** What was chosen, in words. For a batch: a count summary. */
  optionLabel: string
  note: string
  /** ISO time. */
  at: string
}

export interface Submission {
  id: string
  pageUrl: string
  pageTitle: string
  sentAt: string
  marks: { picture: MarkPicture; note: string }[]
  sessionId?: string
  issueKey?: string
}

export type Screen =
  | { name: "inbox" }
  | { name: "review"; reviewId: string }
  | { name: "decisions" }
  | { name: "submissions" }

export interface DeskState {
  reviews: Review[]
  decisions: Decision[]
  submissions: Submission[]
  sessions: Session[]
  issues: Issue[]
  screen: Screen
  /** The fixed "current time" of the sample data, ISO. Nothing reads the real clock. */
  now: string
}

export type DeskAction =
  | {
      type: "assign-submission"
      id: string
      sessionId?: string
      issueKey?: string
    }
  | { type: "open-screen"; screen: Screen }
  | {
      type: "decide"
      reviewId: string
      outcome: Outcome
      optionId?: string
      note: string
    }
  | { type: "add-comment"; reviewId: string; text: string }
  | {
      type: "add-marker"
      reviewId: string
      marker: Omit<Marker, "id" | "n" | "author">
    }
  | {
      type: "update-marker"
      reviewId: string
      markerId: string
      note: string
      color?: MarkColor
      shape?: MarkShape
    }
  | { type: "delete-marker"; reviewId: string; markerId: string }
  | {
      type: "set-frame-verdict"
      reviewId: string
      frameId: string
      verdict: "ok" | "change"
      note?: string
    }
  | { type: "accept-remaining-frames"; reviewId: string }
  | { type: "finish-batch"; reviewId: string }
  | { type: "simulate-arrival" }
