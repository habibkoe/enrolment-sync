# Keep plans and the changelog current

| Assignee | Plan date (WITA) | Branch | Status |
| --- | --- | --- | --- |
| Habib | 2026-12-15 | feature/keep-plan-and-changelog-current | Implemented and verified |

Require a current plan and an Unreleased changelog entry for every completed task, including documentation and workflow changes. Review-driven changes to scope, decisions, acceptance criteria, or verification belong in the plan in the same PR.

Update the team workflow, PR review guide, and PR template. Backfill the changelog for the review rules and record the merge status of the Shared UI and PR review workflow plans.

## Acceptance criteria

- All three workflow documents require an updated changelog and describe when reviewer feedback requires updating the plan in the same PR.
- The changelog records the review workflow changes, and both earlier plans reflect their merged PRs.
- The diff contains only the workflow documents, changelog, and relevant plans, with no whitespace errors.

## Verification results

Confirmed that the team workflow, review guide, and template all require the plan status and changelog to stay current. Verified the Unreleased entry, the merge references on both earlier plans, and the documentation-only diff with git diff --check.
