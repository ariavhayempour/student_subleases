# Security reviews

How and when to check the code for security problems. Three tools, each with its own job:

| Tool                          | What it is                                                                    | How it runs                 | Cost                   |
| ----------------------------- | ----------------------------------------------------------------------------- | --------------------------- | ---------------------- |
| `security-guidance` plugin    | Pattern warnings on every edit, plus a model review of each reply's diff      | Automatic, always on        | Low                    |
| `/security-review` (built in) | Quick review of the current branch's changes                                  | You type it                 | Low                    |
| Claude Security plugin        | Agents hunt for exploitable flaws, then other agents try to disprove each one | You type `/claude-security` | High: minutes to hours |

Keep all three. They overlap a little but catch different things: `security-guidance` catches
mistakes as code is written, `/security-review` checks a branch, and Claude Security audits deeply.

## Schedule

| When                                                                | Run                                                                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Every Claude Code session                                           | Nothing to do: `security-guidance` runs on its own                             |
| Every PR                                                            | `/security-review`                                                             |
| PRs touching a [sensitive area](#sensitive-areas)                   | `/claude-security` → **Scan changes** (instead of or after `/security-review`) |
| Once a month, and before each semester's sublease rush              | `/claude-security` → **Scan codebase**, medium effort                          |
| Once a year, or before a big launch (e.g. many new schools at once) | **Scan codebase** at high effort                                               |
| After a new feature area or an architecture change                  | Update the threat model: `/claude-security:threat-model`                       |
| Once a month                                                        | `pnpm audit` for known-vulnerable dependencies                                 |

A monthly full scan at medium effort is the base. High effort adds a second researcher per component
and a pass across component boundaries, so save it for major milestones.

## Sensitive areas

Changes here get **Scan changes** with Claude Security, not only `/security-review`:

- Auth and identity: `server/auth/`, `server/clerk/`, `app/api/webhooks/clerk/`, `proxy.ts`
- Permission checks: `server/services/actor.ts`, `school-lock.ts`, and any service that checks who
  may read or change a row
- Messaging and live chat: `server/services/messaging*.ts`, `server/realtime/` (private channels)
- Uploads and storage: `server/storage/`, `server/services/photos.ts`, `storage-cleanup.ts`
- Admin and moderation: `app/admin/`, `server/services/admin-*.ts`, `moderation.ts`, `reports.ts`
- Cron routes: `app/api/cron/`
- Rate limits: `server/services/rate-limit.ts` (see `rate-limits.md`)
- Migrations that change grants, row-level security or functions: `server/db/migrations/`

## Running a Claude Security scan

1. Commit or stash first. **Scan changes** reviews committed diffs (the branch, a PR, or one
   commit), not uncommitted edits.
2. Run `/claude-security` and pick **Scan codebase** or **Scan changes**, then the effort. It
   shows the time and token cost for you to approve before it starts.
3. Results go to `CLAUDE-SECURITY-<timestamp>/` in the repo root (`CLAUDE-SECURITY-RESULTS.md`, plus
   `.jsonl` and `.sarif`). The folder has its own `.gitignore`, so it never gets committed.
4. Close the scan view and reopen it later with `/claude-security-view`. To resume a stopped scan:
   `/claude-security continue the scan`.

## Handling findings

1. Read `CLAUDE-SECURITY-RESULTS.md`. Every finding listed has survived the disprove step, but scans
   are nondeterministic, so judge each one against the code.
2. For fixes, use `/claude-security` → **Suggest patches**. Patch files go to the report's
   `patches/` folder and are never applied, committed or pushed for you. Review a patch before
   asking for it to be applied.
3. Every fix gets a regression test (see `testing.md`) that fails before the fix and passes after.
4. Fix high and critical findings before the next deploy. Lower ones go into `docs/TODO/` if they
   can't be fixed right away.
5. For another scanner's results (a SARIF file), use `/claude-security` → **Vulnerability Triage**
   to check each finding against the code.

## Notes and limits

- `security-guidance` also reviews code and scans for live keys on `git commit`, but only on
  commits Claude Code runs. Manual commits in your own terminal skip that layer. The per-edit
  warnings and the end-of-reply review still cover everything Claude writes.
- `.env*` files are never sent for model review. Secrets stay in Vercel and `.env.local` (see
  `environment.md`).
- Not used: gstack (pushes and merges PRs), Trail of Bits `second-opinion` (sends code to other AI
  providers), and other packs that commit on their own. They conflict with the repo's no-commit rule
  or overlap the tools above.
- Claude Security can also review PRs through a GitHub Action. It is not set up: it needs an
  `ANTHROPIC_API_KEY` repo secret and costs per PR. Revisit if more people start contributing.
