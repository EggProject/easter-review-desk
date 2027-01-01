# @easter-review-desk/ui-decision-text

Use `@easter-review-desk/ui-decision-text/decision-text` and the adjacent
`decision-text.css` entry in both clients. The caller supplies its active
web translator. Keep user text intact and resolve outcome, batch and mark
labels through the review state package.

Prepare the note lines before rendering, then pass them to `DecisionNotes`.
A first-line preview may truncate the page name or note. The detail view
keeps the original line breaks. Render text as text nodes. Check receipts,
missing options, empty batches, marks and paragraphs against both catalogues.
