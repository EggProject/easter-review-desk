export const text = `---
name: review-desk
description: >-
  Shows pictures, texts, videos and HTML pages to the user in the Review
  Desk app and returns the user's decision, comments and marks, with the
  tools of the server that serves this skill. Use when the user has to look
  at something and decide: a before and after, a result against its design,
  variants to choose from, a text change, a recording, an HTML mockup or
  prototype, or many pictures at once.
---
# review-desk

## When to use
- The user has to see something to decide: use review_send, never a file
  path, a link or a description in a question.
- You are about to ask the user something they may have answered before:
  use decisions_search first.

## What the words mean
- Review: one question to the user with the media it is about.
- Round: one version of a review. A fix goes into a new round of the same
  review, never into a new review.
- Decision: the user's answer to a round: accepted, accepted with changes,
  or rejected. Only the user makes one.
- Mark: a numbered place with one sentence: an area on a picture, an
  element or an area on an HTML page, a quoted passage in a text, or a
  time in a video. You make marks to show where to look. The user makes
  marks to show what is wrong.

## Desk session
Call session_open once at the beginning of the session. Keep session_id in
the session summary and reuse it after resuming or compacting. Pass it to
review_send and to review_get when listing reviews.

## Procedure
\`\`\`mermaid
flowchart TD
    A{"What do you want from the user?"} -->|to show something and get a decision| B["decisions_search: was this decided before?"]
    A -->|to know what they decided before| S["decisions_search"]
    B --> C{"Is there a valid decision?"}
    C -->|yes| D(["Work by it and do not ask again"])
    C -->|no| E["review_send: one question, the upload reference, options, marks"]
    E --> U["Write the returned url to the user, every time"]
    U --> F{"Did it return a warning?"}
    F -->|yes| G["Fix the picture and send it again to the same review"]
    G --> F
    F -->|no| H["review_follow: returns at once, go on with other work"]
    H --> I{"What arrived as the result of the task?"}
    I -->|accepted| J(["Done: write down the decision id wherever it has to be cited"])
    I -->|changes requested or rejected| K["Work from the comments and the cropped marks"]
    K --> L["review_send to the same review, with one sentence on what changed"]
    L --> F
    I -->|a comment without a decision| M["review_annotate: answer it"]
    M --> H
\`\`\`

1. Search first. Call decisions_search with the page or element name. If a
   decision already answers your question, follow it and do not ask again.
2. One review, one question. If you have two questions, send two reviews.
   After every review_send, write the returned url to the user. Nothing opens
   the app for them.
3. Call review_send with session_id and file (name, type and size in bytes).
   Run the returned curl command in the file's directory. Call review_send
   again with session_id and review, setting review.upload to the returned
   upload reference. For text only, send session_id and review directly.
   Run the download commands from review_get to save crops temporarily.
   For HTML, multiple files or a file over 5 MB, create one zip and name
   each file by its path inside the zip. Give the width each picture was
   taken at and the commit it shows.
4. An HTML mockup or prototype always goes in a zip, with its entry file
   and everything that file loads. Do not send a link to a running server,
   and do not send a screenshot of a page the user has to click through.
5. Mark where to look. Every picture, HTML page and text the user has to
   judge gets at least one mark with one sentence that says what changed
   there. On a picture give the area, on an HTML page the path of the
   element, in a text the quoted passage, in a video the time.
6. Offer options. Say in one sentence what each one means, and flag the one
   you recommend.
7. Many similar pictures go into one batch review, not into many reviews.
8. Read the warnings in the result. A width mismatch means the picture is
   wrong: retake it and send a new round. Nothing checks how old a picture
   is: that is your job. Take each picture from the code you ask about,
   and if a picture is older than that code, say so in the question.
9. Follow the review. Right after review_send, call review_follow with the
   review id. It returns at once, so go on with other work. The user's
   answer arrives by itself as the result of that call. When it arrives,
   read the note word by word and open every cropped mark the user made.
10. After changes requested: fix, retake, and send a new round to the same
   review with one sentence that says what changed.
11. Cite the decision id wherever you record why something is the way it is.

## Pitfalls
- A rejected option comes back. The rounds of a review hold what the user
  refused. Read them before you propose again.
- A side by side made by hand. Do not build an HTML page or a collage to
  compare two pictures. Send both and let the app compare them.
- An upload refused. Sending HTML, multiple files or a file over 5 MB
  without a zip creates nothing. The same applies if a named file is
  missing from the zip. Fix the zip or the name and send again.
- Asking while a review waits. A followed review answers by itself. Do not
  ask the same thing in the chat, and do not call review_get in a loop.
- A comment without a decision. The follow ends with the user's comment.
  Answer with review_annotate and call review_follow again.

## Verification
- After review_send: the result has an id and no warnings.
- After a decision: review_get shows the decision id you cite.
`
