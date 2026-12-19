# The writers' brief

Fill the `{{...}}` fields and save the text as `brief.txt` in the extraction folder. Both writers get the same brief.

```text
# Session diary: write the diary of a Claude Code session, from the files in this folder

Workspace: {{folder}} (read-only for you).
Files you may change: none. Write the diary into your final message only.
Report language: the diary itself in Hungarian, the report field names in English.
Report fields (details at the end): status, diary, blocked.

## Why
The user wants a diary of this session, to be uploaded to the project memory. The session ran from {{first local time}}
to {{last local time}}, local time Europe/Budapest. Every timestamp in the files is already local time.
{{one paragraph: what the session was about and how it ended}}

## Decisions already made (do not reopen)
- The diary has no "open points" section and ends with no open point.
- Every decision of the user is reported with its question and the chosen answer, without adding conditions.
- The user's angry messages are reported by their content (what they asked for or corrected), not quoted with
  their swear words.
{{the user's own decisions about this diary, if any}}

## Not decided (do not decide, put these under `blocked`)
- Anything the files do not show.

## Working rules
- Read only the files named below. Do not run commands, do not write files.
- timeline.txt may be long: read it in parts until you have read all of it.
- Back every fact with what the files say, never guess. Mark anything the files do not settle as unverified.
- Forbidden in the diary: an em dash, an en dash, `--` used as a dash, a semicolon, any invented fact, an open
  point, the user's e-mail address.

## Read first (all in this folder)
- timeline.txt: the user's messages, the assistant's messages (cut at 1500 characters), the questions with their
  options and answers, and each subagent start, in time order
- qa.txt: the question and answer units only
- commits.txt: the commits of the pull requests the session merged
- subagent-reports.txt: the first brief line and the final report of every subagent of the session

## The work
Write the diary in Hungarian markdown with these sections, each with short paragraphs and bullet lists:
1. "## Cél és eredmény": what the user asked, what was built or decided, and the final state.
2. "## Döntések": every question to the user with its answer, and every decision the user stated in a message, in
   time order, with local time. A question the user rejected (its answer line starts with REJECTED) is reported as
   rejected with what the user said, never as an open question.
3. "## Folyamat": the steps in order, each review and fix round with what it fixed. Include one mermaid flowchart
   (flowchart TD, at most 15 nodes, labels in double quotes) of the work from request to result.
4. "## Hibák és tanulságok": each mistake or detour and what was learned, including every correction by the user.
5. "## Mérések": every measured number (test counts, record counts, finding counts, run results) with its source file.

## Acceptance
Nothing to run. Before reporting, check by reading that every time is local time, that the mermaid block parses
(flowchart TD, node ids without spaces, labels in double quotes), and that no forbidden character is in the diary.

## Commit
Do not commit.

## Report
Put the complete report in your final message, plain YAML with the diary as a literal block.
status: done | blocked
diary: |
  <the whole diary>
blocked: list of what the files did not settle, and why
```
