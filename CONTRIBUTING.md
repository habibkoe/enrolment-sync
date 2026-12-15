# Team workflow

1. **Brainstorm and write the plan.** Agree on the goal, scope, and acceptance criteria. Save every task plan in `docs/plan/` before implementation. Record the assignee, date (WITA), branch name, and verification steps. Use `feature/<name>` for features and `bugfix/<name>` for bug fixes.
2. **Finish the current branch before switching tasks.** Check `git status --short --branch`. Review staged, unstaged, and untracked files. Commit pending work that belongs to the current task, then verify that the working tree is clean. Keep unrelated changes with their owner and resolve them before switching branches.
3. **Start from the latest `main`.** Switch to `main`, run `git pull --ff-only origin main`, and create the branch named in the plan. If the pull fails, resolve it before creating the branch.
4. **Implement and verify.** Complete the acceptance checks on the task branch. Record the results and commit the work in logical changes.
5. **Open one pull request per task branch into `develop`.** Keep each task's plan and changes in its own PR. Push the branch and set `develop` as the PR base. Include the plan reference, a summary, and verification results. Use `main` as the starting point for the next task and `develop` as the integration branch.

The [upload and review redesign plan](docs/plan/ui-redesign.md) is an example of how to record design decisions, acceptance criteria, and verification results.
