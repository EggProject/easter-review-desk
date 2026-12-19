#!/usr/bin/env bash
# Csak olvasó áttekintés egy tároló nyitott issue-iról: státusz, nyitott blokkolók,
# sub-issue-k, indítható issue-k és a szabálysértések. Draft issue-ról csak a számát
# kéri le (címet és leírást semmiről nem kér), és a kimenetben csak a darabszámuk áll.
set -euo pipefail

repo="${1:?használat: issue-board.sh OWNER/REPO}"
owner="${repo%%/*}"
name="${repo#*/}"

query='
query($owner: String!, $repo: String!, $endCursor: String) {
  repository(owner: $owner, name: $repo) {
    issues(states: OPEN, first: 100, after: $endCursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        status { name category { key } }
        parent { number }
        blockedBy(first: 50) { totalCount nodes { number state } }
        subIssues(first: 50) { totalCount nodes { number state status { category { key } } } }
      }
    }
  }
}'

gh api graphql --paginate --slurp -f owner="$owner" -f repo="$name" -f query="$query" | jq '
  [.[].data.repository.issues.nodes[]] as $all
  # A Draft csak névvel azonosítható: a kategóriája (backlog) a Backlogé is.
  | ($all | map(select(.status.name != "Draft"))) as $visible
  | ($visible | map({
      number,
      status: (.status.name // null),
      category: (.status.category.key // null),
      parent: (.parent.number // null),
      open_blockers: [.blockedBy.nodes[] | select(.state == "OPEN") | .number],
      sub_issues_total: .subIssues.totalCount,
      open_sub_issues: [.subIssues.nodes[] | select(.state == "OPEN") | .number],
      started_sub_issues: [.subIssues.nodes[] | select(.status.category.key == "started") | .number],
      truncated: (.blockedBy.totalCount > 50 or .subIssues.totalCount > 50)
    })) as $rows
  | {
      draft_count: (($all | length) - ($visible | length)),
      issues: $rows,
      ready: [$rows[] | select((.category == null or .category == "backlog" or .category == "planned")
                               and (.open_blockers | length) == 0
                               and (.open_sub_issues | length) == 0) | .number],
      problems: {
        started_while_blocked: [$rows[] | select(.category == "started" and (.open_blockers | length) > 0)
                                | {number, open_blockers}],
        parent_not_started: [$rows[] | select((.started_sub_issues | length) > 0 and .category != "started")
                             | {number, status, started_sub_issues}],
        parent_all_sub_issues_closed: [$rows[] | select(.sub_issues_total > 0 and (.open_sub_issues | length) == 0)
                                       | .number],
        truncated: [$rows[] | select(.truncated) | .number]
      }
    }'
