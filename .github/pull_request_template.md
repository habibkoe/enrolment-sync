<!-- Open this PR only after the agreed scope is complete, the acceptance criteria are met, and applicable checks have passed. This applies to draft PRs too. -->

## Summary

<!-- Link the plan in docs/plan/. Describe the behavior change and affected flows. -->

## PR route

<!-- Testing: feature/* or bugfix/* → develop. Include test-server scenarios. Release: open a separate PR from the same feature/* or bugfix/* branch → main only after test-server QA passes and the change is ready for release. Link the testing PR and passing QA evidence. Never use develop as the release source. -->

## Verification

<!-- Record commands or manual steps and actual results. Note any unverified paths. Add desktop and mobile screenshots for UI changes. Describe compatibility and data impact for API, schema, or import changes. -->

## Review checklist

Use the PR review rules in `docs/PR_REVIEW.md`. Mark conditional checks as N/A when they do not apply and add a short reason.

- [ ] Existing shared components and variants were reused where applicable.
- [ ] UI spacing, button layout, mobile density, accessibility, and Hugeicons usage were checked.
- [ ] Affected UI copy uses the translator, both catalogs are complete, and the affected flow was checked in English and Indonesian.
- [ ] Backend boundaries, existing contracts, and data integrity were checked.
- [ ] Security checks are complete and no confirmed vulnerabilities remain open in the affected flows.
- [ ] The complete changed feature passed local verification on the task branch, including its applicable entry points, integrations, and failure paths. The plan records the tested commit, steps, and results.
- [ ] The Unreleased changelog entry reflects the completed task, including changes made during review.
- [ ] Any review-driven changes to scope, decisions, acceptance criteria, or verification are recorded in the plan in this PR.
