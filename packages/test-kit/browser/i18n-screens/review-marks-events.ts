import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Locator, type Page } from "@playwright/test"
import {
  reviewMarksFixture,
  reviewMarksSample,
  type ReviewMarksFixture
} from "../../fixtures/i18n-screens/review-marks.ts"

type MarkColorName = keyof ReviewMarksFixture["marks"]["colorNames"]
type MarkShapeName = keyof ReviewMarksFixture["marks"]["shapeNames"]

function markRow(page: Page, note: string): Locator {
  return page.getByRole("listitem").filter({ hasText: note })
}

function markRowButton(page: Page, note: string): Locator {
  return markRow(page, note).getByRole("button", { name: note })
}

function markEditButton(
  page: Page,
  fixture: ReviewMarksFixture,
  note: string,
  n: number
): Locator {
  return markRow(page, note).getByRole("button", {
    name: fixture.marks.editLabel(n),
    exact: true
  })
}

function markDeleteButton(
  page: Page,
  fixture: ReviewMarksFixture,
  note: string,
  n: number
): Locator {
  return markRow(page, note).getByRole("button", {
    name: fixture.marks.deleteLabel(n),
    exact: true
  })
}

function markNoteField(
  page: Page,
  fixture: ReviewMarksFixture,
  n: number
): Locator {
  return page.getByRole("textbox", {
    name: fixture.marks.noteLabel(n),
    exact: true
  })
}

function markColorGroup(page: Page, fixture: ReviewMarksFixture): Locator {
  return page.getByRole("group", {
    name: fixture.marks.colorGroup,
    exact: true
  })
}

function markColorButton(
  page: Page,
  fixture: ReviewMarksFixture,
  color: MarkColorName
): Locator {
  return markColorGroup(page, fixture).getByRole("button", {
    name: fixture.marks.colorNames[color],
    exact: true
  })
}

function markShapeGroup(page: Page, fixture: ReviewMarksFixture): Locator {
  return page.getByRole("group", {
    name: fixture.marks.shapeGroup,
    exact: true
  })
}

function markShapeButton(
  page: Page,
  fixture: ReviewMarksFixture,
  shape: MarkShapeName
): Locator {
  return markShapeGroup(page, fixture).getByRole("button", {
    name: fixture.marks.shapeNames[shape],
    exact: true
  })
}

function markSaveButton(page: Page, fixture: ReviewMarksFixture): Locator {
  return page.getByRole("button", { name: fixture.marks.save, exact: true })
}

function markCancelButton(page: Page, fixture: ReviewMarksFixture): Locator {
  return page.getByRole("button", { name: fixture.marks.cancel, exact: true })
}

function markOverlayButton(
  page: Page,
  fixture: ReviewMarksFixture,
  n: number
): Locator {
  return page.getByRole("button", {
    name: fixture.marks.target(n),
    exact: true
  })
}

/**
 * The overlay tooltip of a mark. Both client implementations expose the
 * popup as `data-slot="tooltip-content"`; the `:visible` filter leaves out
 * the closed tooltips that a client keeps in the document.
 */
async function expectMarkTooltip(
  page: Page,
  trigger: Locator,
  note: string
): Promise<void> {
  await trigger.hover()
  const tooltip = page.locator('[data-slot="tooltip-content"]:visible')
  await expect(tooltip).toHaveCount(1)
  await expect(tooltip).toHaveText(note)
}

/** Whether the focused note field of the mark editor has its caret at the end. */
async function noteCaretAtEnd(field: Locator): Promise<boolean> {
  return field.evaluate(
    (element) =>
      element instanceof HTMLTextAreaElement &&
      element.selectionStart === element.value.length &&
      element.selectionEnd === element.value.length
  )
}

type RectangleBox = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

type NormalizedRectangle = {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

function escapeRegularExpression(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function rectangleInPicture(
  picture: RectangleBox,
  rectangle: NormalizedRectangle
): RectangleBox {
  return {
    x: picture.x + rectangle.x * picture.width,
    y: picture.y + rectangle.y * picture.height,
    width: rectangle.w * picture.width,
    height: rectangle.h * picture.height
  }
}

async function expectRectangleWithin(
  locator: Locator,
  expected: RectangleBox,
  tolerancePx: number
): Promise<void> {
  const actual = await locator.boundingBox()
  if (actual === null) throw new Error("Missing drawn rectangle")
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(tolerancePx)
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(tolerancePx)
  expect(Math.abs(actual.width - expected.width)).toBeLessThanOrEqual(tolerancePx)
  expect(Math.abs(actual.height - expected.height)).toBeLessThanOrEqual(tolerancePx)
}

/**
 * Drives the marks screen through selection, editing, cancelling, saving,
 * color and shape changes, deletion and drawing a new rectangle with the
 * mouse. Every step waits on the resulting DOM state, attribute, accessible
 * name, focus or measured rectangle; the texts and expected data live in the
 * review-marks fixture. Works unchanged on the React reference, the Effect UI
 * web test screen and the Effect UI extension pages.
 */
export async function useMarks(page: Page, language: Language): Promise<void> {
  const fixture = await reviewMarksFixture(language)
  const { marks } = fixture
  const agent = reviewMarksSample.marks.agent
  const user = reviewMarksSample.marks.user
  const drawing = reviewMarksSample.drawing
  const cancelled = reviewMarksSample.cancelledEdit
  const saved = reviewMarksSample.savedEdit

  const agentRow = markRow(page, agent.note)
  const userRow = markRow(page, user.note)
  const agentOverlay = markOverlayButton(page, fixture, agent.n)
  const userOverlay = markOverlayButton(page, fixture, user.n)
  const noteField = markNoteField(page, fixture, user.n)

  // Initial rows, permission evidence and unselected overlay.
  await expect(
    page.getByRole("heading", { name: marks.title, exact: true })
  ).toBeVisible()
  await expect(page.getByRole("listitem")).toHaveCount(2)
  await expect(agentRow).toContainText(marks.author.agent)
  await expect(agentRow).toContainText(agent.note)
  await expect(userRow).toContainText(marks.author.user)
  await expect(userRow).toContainText(user.note)
  await expect(agentRow.getByRole("button")).toHaveCount(1)
  await expect(
    agentRow.getByRole("button", {
      name: marks.editLabel(agent.n),
      exact: true
    })
  ).toHaveCount(0)
  await expect(
    agentRow.getByRole("button", {
      name: marks.deleteLabel(agent.n),
      exact: true
    })
  ).toHaveCount(0)
  await expect(markEditButton(page, fixture, user.note, user.n)).toBeVisible()
  await expect(
    markDeleteButton(page, fixture, user.note, user.n)
  ).toBeVisible()
  await expect(agentOverlay).toBeVisible()
  await expect(userOverlay).toBeVisible()
  await expect(agentOverlay).not.toHaveAttribute("aria-current")
  await expect(userOverlay).not.toHaveAttribute("aria-current")
  await expect(markRowButton(page, agent.note)).not.toHaveAttribute(
    "aria-current"
  )
  await expect(markRowButton(page, user.note)).not.toHaveAttribute(
    "aria-current"
  )

  // Selection by overlay click, then by keyboard on the row button.
  await userOverlay.click()
  await expect(userOverlay).toHaveAttribute("aria-current", "true")
  await expect(markRowButton(page, user.note)).toHaveAttribute(
    "aria-current",
    "true"
  )
  await expect(agentOverlay).not.toHaveAttribute("aria-current")
  await expect(markRowButton(page, agent.note)).not.toHaveAttribute(
    "aria-current"
  )
  await markRowButton(page, agent.note).press("Enter")
  await expect(agentOverlay).toHaveAttribute("aria-current", "true")
  await expect(markRowButton(page, agent.note)).toHaveAttribute(
    "aria-current",
    "true"
  )
  await expect(userOverlay).not.toHaveAttribute("aria-current")
  await expect(markRowButton(page, user.note)).not.toHaveAttribute(
    "aria-current"
  )

  // Open the editor: fields, focus, initial values and hidden row actions.
  await markEditButton(page, fixture, user.note, user.n).click()
  await expect(noteField).toBeVisible()
  await expect(noteField).toHaveValue(user.note)
  await expect(noteField).toBeFocused()
  expect(await noteCaretAtEnd(noteField)).toBe(true)
  await expect(markColorGroup(page, fixture)).toBeVisible()
  await expect(markShapeGroup(page, fixture)).toBeVisible()
  await expect(markColorButton(page, fixture, user.color)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markColorButton(page, fixture, "green")).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await expect(markShapeButton(page, fixture, user.shape)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markShapeButton(page, fixture, "rect")).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await expect(markSaveButton(page, fixture)).toBeEnabled()
  await expect(markCancelButton(page, fixture)).toBeEnabled()
  await expect(
    markEditButton(page, fixture, user.note, user.n)
  ).toHaveCount(0)
  await expect(
    markDeleteButton(page, fixture, user.note, user.n)
  ).toHaveCount(0)
  await expect(agentRow.getByRole("button")).toHaveCount(1)

  // Escape cancels without changing the mark.
  await noteField.press("Escape")
  await expect(noteField).toHaveCount(0)
  await expect(markSaveButton(page, fixture)).toHaveCount(0)
  await expect(markCancelButton(page, fixture)).toHaveCount(0)
  await expect(markRow(page, user.note)).toContainText(user.note)
  await expect(markEditButton(page, fixture, user.note, user.n)).toBeVisible()
  await expectMarkTooltip(page, userOverlay, user.note)

  // Editing the note, color and shape, then Cancel, changes nothing.
  await markEditButton(page, fixture, user.note, user.n).click()
  await expect(noteField).toBeVisible()
  await noteField.fill(cancelled.note)
  await markColorButton(page, fixture, cancelled.color).click()
  await markShapeButton(page, fixture, cancelled.shape).click()
  await expect(markColorButton(page, fixture, cancelled.color)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markColorButton(page, fixture, user.color)).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await expect(markShapeButton(page, fixture, cancelled.shape)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markShapeButton(page, fixture, user.shape)).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await markCancelButton(page, fixture).click()
  await expect(noteField).toHaveCount(0)
  await expect(markRow(page, user.note)).toContainText(user.note)
  await expect(page.getByText(cancelled.note, { exact: true })).toHaveCount(0)
  await expectMarkTooltip(page, userOverlay, user.note)

  // Reopen: the original values are intact. Then save new values.
  await markEditButton(page, fixture, user.note, user.n).click()
  await expect(noteField).toBeVisible()
  await expect(noteField).toHaveValue(user.note)
  await expect(noteField).toBeFocused()
  await expect(markColorButton(page, fixture, user.color)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markShapeButton(page, fixture, user.shape)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await noteField.fill("")
  await expect(markSaveButton(page, fixture)).toBeDisabled()
  await noteField.fill("   ")
  await expect(markSaveButton(page, fixture)).toBeDisabled()
  await noteField.fill(saved.note)
  await expect(markSaveButton(page, fixture)).toBeEnabled()
  await markColorButton(page, fixture, saved.color).press("Enter")
  await markShapeButton(page, fixture, saved.shape).press("Space")
  await expect(markColorButton(page, fixture, saved.color)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markColorButton(page, fixture, user.color)).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await expect(markShapeButton(page, fixture, saved.shape)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markShapeButton(page, fixture, user.shape)).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await markSaveButton(page, fixture).click()
  await expect(noteField).toHaveCount(0)
  await expect(markRow(page, saved.note)).toContainText(saved.note)
  await expect(page.getByText(user.note, { exact: true })).toHaveCount(0)
  await expectMarkTooltip(page, userOverlay, saved.note)

  // Reopening proves the saved note, color and shape were stored.
  await markEditButton(page, fixture, saved.note, user.n).click()
  await expect(noteField).toBeVisible()
  await expect(noteField).toHaveValue(saved.note)
  await expect(markColorButton(page, fixture, saved.color)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markColorButton(page, fixture, user.color)).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await expect(markShapeButton(page, fixture, saved.shape)).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(markShapeButton(page, fixture, user.shape)).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await markCancelButton(page, fixture).click()
  await expect(noteField).toHaveCount(0)

  // Delete the user mark: only the agent mark and its single action remain.
  await markDeleteButton(page, fixture, saved.note, user.n).click()
  await expect(markRow(page, saved.note)).toHaveCount(0)
  await expect(userOverlay).toHaveCount(0)
  await expect(page.getByRole("listitem")).toHaveCount(1)
  await expect(markRow(page, agent.note)).toContainText(agent.note)
  await expect(agentOverlay).toBeVisible()
  await expect(agentRow.getByRole("button")).toHaveCount(1)
  await expect(
    page.getByRole("button", { name: marks.editLabel(user.n), exact: true })
  ).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: marks.deleteLabel(user.n), exact: true })
  ).toHaveCount(0)
  await expect(page.getByText(saved.note, { exact: true })).toHaveCount(0)

  // The real draw toggle shows the sample draft; a real mouse drag replaces
  // it with the dragged rectangle.
  const drawToggle = page.getByRole("button", {
    name: marks.draw,
    exact: true
  })
  await expect(drawToggle).toHaveAttribute("aria-pressed", "false")
  await drawToggle.click()
  await expect(drawToggle).toHaveAttribute("aria-pressed", "true")
  const picture = page.locator(
    '[data-example="picture-mark-overlay"] .control-example-picture'
  )
  await picture.scrollIntoViewIfNeeded()
  const draft = page.locator("[data-mark-draft]")
  await expect(draft).toHaveCount(1)
  await expect(draft).toBeVisible()
  const pictureBox = await picture.boundingBox()
  if (pictureBox === null) throw new Error("Missing mark picture")
  await expectRectangleWithin(
    draft,
    rectangleInPicture(pictureBox, drawing.initial),
    drawing.tolerancePx
  )
  const startPoint = {
    x: Math.round(pictureBox.x + drawing.from.x * pictureBox.width),
    y: Math.round(pictureBox.y + drawing.from.y * pictureBox.height)
  }
  const endPoint = {
    x: Math.round(pictureBox.x + drawing.to.x * pictureBox.width),
    y: Math.round(pictureBox.y + drawing.to.y * pictureBox.height)
  }
  const drawnRectangle: RectangleBox = {
    x: Math.min(startPoint.x, endPoint.x),
    y: Math.min(startPoint.y, endPoint.y),
    width: Math.abs(endPoint.x - startPoint.x),
    height: Math.abs(endPoint.y - startPoint.y)
  }
  const preview = page.locator("[data-mark-preview]")
  await expect(preview).toHaveCount(0)
  await page.mouse.move(startPoint.x, startPoint.y)
  await page.mouse.down()
  await page.mouse.move(endPoint.x, endPoint.y)
  await expect(preview).toHaveCount(1)
  await expect(preview).toBeVisible()
  await expectRectangleWithin(preview, drawnRectangle, drawing.tolerancePx)
  await page.mouse.up()
  await expect(preview).toHaveCount(0)
  await expect(draft).toBeVisible()
  await expectRectangleWithin(draft, drawnRectangle, drawing.tolerancePx)
  await expect(drawToggle).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("listitem")).toHaveCount(1)
}

function reviewHeader(page: Page, title: string): Locator {
  return page.locator("header").filter({
    has: page.getByRole("heading", { name: title, level: 1 })
  })
}

function reviewTab(page: Page, name: string): Locator {
  return page.getByRole("tab", { name, exact: true })
}

function reviewPanel(page: Page, name: string): Locator {
  return page.getByRole("tabpanel", { name, exact: true })
}

/**
 * Drives the review screen through its tabs, the decision form and its draft,
 * full screen with both exits, a new comment, the facts, and the submitted
 * decision. Selection moves by keyboard on the tabs and by click elsewhere.
 * The submitted decision and comment must be answered by the caller's mocked
 * routes with the fixture's `reviewMarksResponses`. Works unchanged on the
 * React reference, the Effect UI web test screen and the Effect UI extension
 * pages.
 */
export async function useReview(page: Page, language: Language): Promise<void> {
  const fixture = await reviewMarksFixture(language)
  const { review } = fixture
  const labels = review.labels
  const sample = reviewMarksSample.review

  const decisionTab = reviewTab(page, review.tabs.decision)
  const commentsTabInitial = reviewTab(
    page,
    review.tabs.comments(sample.comments.length)
  )
  const roundsTab = reviewTab(page, review.tabs.rounds(sample.rounds.length))
  const factsTab = reviewTab(page, review.tabs.facts)
  const header = reviewHeader(page, sample.title)
  const queue = page.getByRole("navigation", {
    name: labels.frame.queue,
    exact: true
  })

  // Header, queue position and initial decision panel.
  await expect(
    page.getByRole("heading", { name: sample.title, level: 1 })
  ).toBeVisible()
  await expect(header.getByText(labels.kindSingle, { exact: true })).toBeVisible()
  await expect(
    header.getByText(sample.issueKey, { exact: true })
  ).toBeVisible()
  await expect(
    header.getByText(sample.sessionId, { exact: true })
  ).toBeVisible()
  await expect(
    header.getByText(labels.statuses["waiting-user"], { exact: true })
  ).toBeVisible()
  await expect(queue).toBeVisible()
  await expect(queue).toContainText(labels.positionOne)
  await expect(
    queue.getByRole("button", { name: labels.frame.previous, exact: true })
  ).toBeDisabled()
  await expect(
    queue.getByRole("button", { name: labels.frame.next, exact: true })
  ).toBeDisabled()

  await expect(decisionTab).toHaveAttribute("aria-selected", "true")
  await expect(commentsTabInitial).toHaveAttribute("aria-selected", "false")
  await expect(roundsTab).toHaveAttribute("aria-selected", "false")
  await expect(factsTab).toHaveAttribute("aria-selected", "false")

  const decisionPanelInitial = reviewPanel(page, review.tabs.decision)
  await expect(decisionPanelInitial).toBeVisible()
  await expect(
    decisionPanelInitial.getByText(sample.question, { exact: true })
  ).toBeVisible()
  const optionsGroup = decisionPanelInitial.getByRole("radiogroup", {
    name: labels.sidePanel.decision.options,
    exact: true
  })
  await expect(optionsGroup).toBeVisible()
  const compactRadio = decisionPanelInitial.getByRole("radio", {
    name: sample.option.label
  })
  const otherRadio = decisionPanelInitial.getByRole("radio", {
    name: sample.otherOption.label
  })
  await expect(compactRadio).toHaveAttribute("aria-checked", "false")
  await expect(otherRadio).toHaveAttribute("aria-checked", "false")
  await expect(compactRadio).toHaveAccessibleDescription(
    sample.option.description
  )
  await expect(otherRadio).toHaveAccessibleDescription(
    sample.otherOption.description
  )
  await expect(
    decisionPanelInitial.getByText(labels.sidePanel.decision.recommended, {
      exact: true
    })
  ).toBeVisible()

  const decisionNote = decisionPanelInitial.getByRole("textbox", {
    name: labels.sidePanel.decision.comment,
    exact: true
  })
  await expect(decisionNote).toHaveValue("")
  await expect(decisionNote).toBeEnabled()
  const accept = decisionPanelInitial.getByRole("button", {
    name: labels.sidePanel.decision.accept,
    exact: true
  })
  const change = decisionPanelInitial.getByRole("button", {
    name: labels.sidePanel.decision.change,
    exact: true
  })
  const reject = decisionPanelInitial.getByRole("button", {
    name: labels.sidePanel.decision.reject,
    exact: true
  })
  await expect(accept).toBeDisabled()
  await expect(change).toBeDisabled()
  await expect(reject).toBeDisabled()
  const bothHints =
    labels.sidePanel.decision.optionHint +
    " " +
    labels.sidePanel.decision.noteHint
  await expect(
    decisionPanelInitial.getByText(bothHints, { exact: true })
  ).toBeVisible()

  // Pick the option, then write the note: buttons and hints follow.
  await compactRadio.click()
  await expect(compactRadio).toHaveAttribute("aria-checked", "true")
  await expect(otherRadio).toHaveAttribute("aria-checked", "false")
  await expect(accept).toBeEnabled()
  await expect(change).toBeDisabled()
  await expect(reject).toBeDisabled()
  await expect(
    decisionPanelInitial.getByText(labels.sidePanel.decision.noteHint, {
      exact: true
    })
  ).toBeVisible()
  await expect(
    decisionPanelInitial.getByText(labels.sidePanel.decision.optionHint)
  ).toHaveCount(0)

  // Full screen from the header before the note: the maximized bar shows the
  // title and the visible exit with its Escape hint. Escape and the exit
  // button both restore the same decision state.
  const maximize = page.getByRole("button", {
    name: labels.frame.full,
    exact: true
  })
  const exitFullScreen = page.getByRole("button", { name: labels.frame.exit })
  const maximizedTitle = page.getByRole("heading", {
    level: 2,
    name: sample.title,
    exact: true
  })
  const viewerImage = page.locator(".review-example-viewer-image")
  const fullScreenFocus = new RegExp(
    "^(?:" +
      escapeRegularExpression(labels.frame.full) +
      "|" +
      escapeRegularExpression(labels.frame.exit) +
      ")"
  )
  const expectRestoredReview = async () => {
    await expect(decisionTab).toHaveAttribute("aria-selected", "true")
    await expect(decisionPanelInitial).toBeVisible()
    await expect(compactRadio).toHaveAttribute("aria-checked", "true")
    await expect(otherRadio).toHaveAttribute("aria-checked", "false")
    await expect(decisionNote).toHaveValue("")
    await expect(accept).toBeEnabled()
    await expect(change).toBeDisabled()
    await expect(reject).toBeDisabled()
    await expect(
      decisionPanelInitial.getByText(labels.sidePanel.decision.noteHint, {
        exact: true
      })
    ).toBeVisible()
    await expect(viewerImage).toBeVisible()
  }
  const expectFullScreen = async () => {
    await expect(maximizedTitle).toBeVisible()
    await expect(exitFullScreen).toBeVisible()
    await expect(exitFullScreen).toContainText(labels.frame.escape)
    await expect(viewerImage).toBeVisible()
    await expect(decisionPanelInitial).toBeHidden()
    await expect(decisionTab).toBeHidden()
    await expect(page.locator(":focus")).toHaveAccessibleName(fullScreenFocus)
  }
  await expect(exitFullScreen).toHaveCount(0)
  await expect(maximizedTitle).toHaveCount(0)
  await maximize.click()
  await expectFullScreen()
  await page.keyboard.press("Escape")
  await expect(exitFullScreen).toHaveCount(0)
  await expect(maximizedTitle).toHaveCount(0)
  await expect(maximize).toBeFocused()
  await expectRestoredReview()
  await maximize.press("Enter")
  await expectFullScreen()
  await exitFullScreen.click()
  await expect(exitFullScreen).toHaveCount(0)
  await expect(maximizedTitle).toHaveCount(0)
  await expectRestoredReview()

  await decisionNote.fill(sample.decision.note)
  await expect(decisionNote).toHaveValue(sample.decision.note)
  await expect(accept).toBeEnabled()
  await expect(change).toBeEnabled()
  await expect(reject).toBeEnabled()
  await expect(
    decisionPanelInitial.getByText(labels.sidePanel.decision.optionHint)
  ).toHaveCount(0)
  await expect(
    decisionPanelInitial.getByText(labels.sidePanel.decision.noteHint, {
      exact: true
    })
  ).toHaveCount(0)

  // Keyboard moves focus to the Comments tab without selecting it.
  await decisionTab.focus()
  await page.keyboard.press("ArrowRight")
  await expect(commentsTabInitial).toBeFocused()
  await expect(decisionTab).toHaveAttribute("aria-selected", "true")
  await expect(commentsTabInitial).toHaveAttribute("aria-selected", "false")
  await page.keyboard.press("Enter")
  await expect(commentsTabInitial).toHaveAttribute("aria-selected", "true")
  await expect(decisionTab).toHaveAttribute("aria-selected", "false")

  // Initial comments list and form; the draft is typed but not sent yet.
  const commentsPanelInitial = reviewPanel(
    page,
    review.tabs.comments(sample.comments.length)
  )
  await expect(commentsPanelInitial).toBeVisible()
  const commentField = commentsPanelInitial.getByRole("textbox", {
    name: labels.sidePanel.comments.addComment,
    exact: true
  })
  await expect(commentField).toHaveValue("")
  await expect(commentField).toBeEnabled()
  await expect(
    commentsPanelInitial.getByRole("button", {
      name: labels.sidePanel.comments.commentScope,
      exact: true
    })
  ).toBeEnabled()
  const send = commentsPanelInitial.getByRole("button", {
    name: labels.sidePanel.comments.send,
    exact: true
  })
  await expect(send).toBeDisabled()
  const commentsListBefore = commentsPanelInitial.getByRole("listitem")
  await expect(commentsListBefore).toHaveCount(sample.comments.length)
  for (const [index, comment] of sample.comments.entries()) {
    const item = commentsListBefore.nth(index)
    await expect(item).toContainText(
      labels.sidePanel.comments.author[comment.author]
    )
    await expect(item).toContainText(labels.now)
    await expect(item).toContainText(comment.text)
  }
  await commentField.fill(sample.comment.text)
  await expect(commentField).toHaveValue(sample.comment.text)
  await expect(send).toBeEnabled()

  // Rounds, newest first, with the existing decision badges and note.
  await roundsTab.click()
  await expect(roundsTab).toHaveAttribute("aria-selected", "true")
  const roundsPanel = reviewPanel(
    page,
    review.tabs.rounds(sample.rounds.length)
  )
  await expect(roundsPanel).toBeVisible()
  const roundsList = roundsPanel.getByRole("listitem")
  await expect(roundsList).toHaveCount(sample.rounds.length)
  for (const [index, round] of sample.rounds.entries()) {
    const item = roundsList.nth(index)
    await expect(item).toContainText(review.roundTitle(round.n))
    await expect(item).toContainText(labels.sentNow)
    await expect(item).toContainText(labels.sidePanel.rounds.author.agent)
    await expect(item).toContainText(round.summary)
    await expect(item).toContainText(labels.sidePanel.rounds.author.user)
    await expect(item).toContainText(labels.sidePanel.rounds.decided)
    await expect(item).toContainText(
      labels.sidePanel.decision.outcomes[round.outcome]
    )
    await expect(item).not.toContainText(sample.decision.note)
    if (round.note !== "") {
      await expect(item).toContainText(round.note)
    }
  }

  // Facts: issue, session, page, tags and received time.
  await factsTab.click()
  await expect(factsTab).toHaveAttribute("aria-selected", "true")
  const factsPanel = reviewPanel(page, review.tabs.facts)
  await expect(factsPanel).toBeVisible()
  const factRows = factsPanel.locator("dl > div")
  await expect(factRows).toHaveCount(5)
  const facts: ReadonlyArray<readonly [string, string]> = [
    [
      labels.sidePanel.facts.issue,
      sample.issueKey + " · " + sample.issueTitle
    ],
    [labels.sidePanel.facts.session, sample.sessionId],
    [labels.sidePanel.facts.page, sample.page]
  ]
  for (const [index, [label, value]] of facts.entries()) {
    const row = factRows.nth(index)
    await expect(row.locator("dt")).toHaveText(label)
    await expect(row.locator("dd")).toHaveText(value)
  }
  const tagsRow = factRows.nth(3)
  await expect(tagsRow.locator("dt")).toHaveText(labels.sidePanel.facts.tags)
  for (const tag of sample.tags) {
    await expect(
      tagsRow.locator("dd").getByText(tag, { exact: true })
    ).toBeVisible()
  }
  const receivedRow = factRows.nth(4)
  await expect(receivedRow.locator("dt")).toHaveText(
    labels.sidePanel.facts.received
  )
  await expect(receivedRow.locator("dd")).toHaveText(labels.now)

  // Arrow keys move focus back to Decision without selecting it; Enter selects it.
  await factsTab.focus()
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  await expect(decisionTab).toBeFocused()
  await expect(factsTab).toHaveAttribute("aria-selected", "true")
  await expect(decisionTab).toHaveAttribute("aria-selected", "false")
  await page.keyboard.press("Enter")
  await expect(decisionTab).toHaveAttribute("aria-selected", "true")

  // The decision draft survived the tab switches.
  const decisionPanelReady = reviewPanel(page, review.tabs.decision)
  await expect(decisionPanelReady).toBeVisible()
  await expect(
    decisionPanelReady.getByRole("radio", { name: sample.option.label })
  ).toHaveAttribute("aria-checked", "true")
  await expect(
    decisionPanelReady.getByRole("textbox", {
      name: labels.sidePanel.decision.comment,
      exact: true
    })
  ).toHaveValue(sample.decision.note)

  // The comment draft also survived. Space on Send submits it.
  await commentsTabInitial.click()
  await expect(commentsTabInitial).toHaveAttribute("aria-selected", "true")
  const commentsPanel = reviewPanel(
    page,
    review.tabs.comments(sample.comments.length)
  )
  await expect(commentsPanel).toBeVisible()
  const commentFieldBeforeSend = commentsPanel.getByRole("textbox", {
    name: labels.sidePanel.comments.addComment,
    exact: true
  })
  await expect(commentFieldBeforeSend).toHaveValue(sample.comment.text)
  const sendBeforeSend = commentsPanel.getByRole("button", {
    name: labels.sidePanel.comments.send,
    exact: true
  })
  await expect(sendBeforeSend).toBeEnabled()
  await sendBeforeSend.press("Space")

  const commentsTabAfter = reviewTab(
    page,
    review.tabs.comments(sample.comments.length + 1)
  )
  await expect(commentsTabAfter).toHaveAttribute("aria-selected", "true")
  const commentsPanelAfter = reviewPanel(
    page,
    review.tabs.comments(sample.comments.length + 1)
  )
  await expect(commentsPanelAfter).toBeVisible()
  const commentFieldAfter = commentsPanelAfter.getByRole("textbox", {
    name: labels.sidePanel.comments.addComment,
    exact: true
  })
  await expect(commentFieldAfter).toHaveValue("")
  const sendAfter = commentsPanelAfter.getByRole("button", {
    name: labels.sidePanel.comments.send,
    exact: true
  })
  await expect(sendAfter).toBeDisabled()
  const commentsListAfter = commentsPanelAfter.getByRole("listitem")
  await expect(commentsListAfter).toHaveCount(sample.comments.length + 1)
  for (const [index, comment] of sample.comments.entries()) {
    const item = commentsListAfter.nth(index)
    await expect(item).toContainText(
      labels.sidePanel.comments.author[comment.author]
    )
    await expect(item).toContainText(comment.text)
  }
  const addedComment = commentsListAfter.nth(sample.comments.length)
  await expect(addedComment).toContainText(
    labels.sidePanel.comments.author[sample.comment.author]
  )
  await expect(addedComment).toContainText(labels.now)
  await expect(addedComment).toContainText(sample.comment.text)

  // Accept the decision with the preserved draft.
  await decisionTab.click()
  await expect(decisionTab).toHaveAttribute("aria-selected", "true")
  const decisionPanelFinal = reviewPanel(page, review.tabs.decision)
  await expect(decisionPanelFinal).toBeVisible()
  await expect(
    decisionPanelFinal.getByRole("radio", { name: sample.option.label })
  ).toHaveAttribute("aria-checked", "true")
  await expect(
    decisionPanelFinal.getByRole("textbox", {
      name: labels.sidePanel.decision.comment,
      exact: true
    })
  ).toHaveValue(sample.decision.note)
  const acceptFinal = decisionPanelFinal.getByRole("button", {
    name: labels.sidePanel.decision.accept,
    exact: true
  })
  await expect(acceptFinal).toBeEnabled()
  await acceptFinal.click()

  // The decision summary replaces the form.
  const decisionAlert = decisionPanelFinal.getByRole("alert")
  await expect(decisionAlert).toBeVisible()
  await expect(
    decisionAlert.getByText(
      labels.sidePanel.decision.outcomes[sample.decision.outcome],
      { exact: true }
    )
  ).toBeVisible()
  await expect(
    decisionAlert.getByText(sample.option.label, { exact: true })
  ).toBeVisible()
  await expect(
    decisionAlert.getByText(sample.decision.note, { exact: true })
  ).toBeVisible()
  await expect(
    decisionAlert.getByText(labels.now, { exact: true })
  ).toBeVisible()
  await expect(decisionPanelFinal.getByRole("radio")).toHaveCount(0)
  await expect(decisionPanelFinal.getByRole("textbox")).toHaveCount(0)
  await expect(
    decisionPanelFinal.getByRole("button", {
      name: labels.sidePanel.decision.accept,
      exact: true
    })
  ).toHaveCount(0)

  // Header status and queue follow the decision.
  await expect(
    header.getByText(labels.statuses.decided, { exact: true })
  ).toBeVisible()
  await expect(
    header.getByText(labels.statuses["waiting-user"], { exact: true })
  ).toHaveCount(0)
  const queueAfter = page.getByRole("navigation", {
    name: labels.frame.queue,
    exact: true
  })
  await expect(
    queueAfter.getByText(labels.waitingZero, { exact: true })
  ).toBeVisible()
  await expect(
    queueAfter.getByRole("button", { name: labels.frame.next, exact: true })
  ).toBeDisabled()
  await expect(
    queueAfter.getByRole("button", { name: labels.frame.previous, exact: true })
  ).toHaveCount(0)

  // The newest round carries the submitted outcome and note.
  await roundsTab.click()
  await expect(roundsTab).toHaveAttribute("aria-selected", "true")
  const roundsPanelAfter = reviewPanel(
    page,
    review.tabs.rounds(sample.rounds.length)
  )
  await expect(roundsPanelAfter).toBeVisible()
  const roundsAfter = roundsPanelAfter.getByRole("listitem")
  await expect(roundsAfter).toHaveCount(sample.rounds.length)
  const newestRound = sample.rounds[0]
  const firstRound = sample.rounds[1]
  await expect(roundsAfter.nth(0)).toContainText(
    review.roundTitle(newestRound.n)
  )
  await expect(roundsAfter.nth(0)).toContainText(newestRound.summary)
  await expect(roundsAfter.nth(0)).toContainText(
    labels.sidePanel.decision.outcomes[newestRound.outcome]
  )
  await expect(roundsAfter.nth(0)).toContainText(sample.decision.note)
  await expect(roundsAfter.nth(1)).toContainText(
    review.roundTitle(firstRound.n)
  )
  await expect(roundsAfter.nth(1)).toContainText(firstRound.summary)
  await expect(roundsAfter.nth(1)).toContainText(firstRound.note)
}
