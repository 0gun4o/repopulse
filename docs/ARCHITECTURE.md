# Architecture

RepoPulse is one Next.js process and one SQLite file. There is no queue, no
cache server and no separate backend.

```
Browser ──► Next.js pages (server components) ──► analytics.ts ──► SQLite
   │
   └─ add / refresh / remove / export ──► /api routes ──► sync.ts ──► GitHub REST API
                                                             └──────► SQLite
```

Pages never call GitHub. Only a sync does, so browsing the dashboard costs no
API quota and keeps working when GitHub is down.

## Modules

| Path | Responsibility |
| --- | --- |
| `src/lib/github.ts` | HTTP client, error classification, pagination, one fetcher per data section |
| `src/lib/sync.ts` | Runs the fetchers, merges with stored data, records warnings and a daily snapshot |
| `src/lib/db.ts` | SQLite schema and queries |
| `src/lib/analytics.ts` | Pure functions that turn stored data into statistics |
| `src/lib/health.ts` | Pure function that turns stored data into the health score |
| `src/lib/export.ts` | JSON, CSV and Markdown reports |
| `src/lib/http.ts` | Maps errors to JSON API responses |
| `src/proxy.ts` | Optional password, cross-site request protection |
| `src/app/` | Pages and API routes |
| `src/components/` | Charts and client-side controls |

## Storage

| Table | Contents |
| --- | --- |
| `repositories` | One row per repository, keyed by GitHub's numeric id so renames keep their history. The normalised sync result is stored as JSON. |
| `snapshots` | One row per repository per UTC day: stars, forks, watchers, open issues, open PRs, release downloads. |

Statistics are computed when read, not stored, so changing a formula never
needs a migration. Snapshots cannot be fetched again from GitHub. They are the
only data that is lost for good if the database is deleted.

## Decisions

**SQLite through `node:sqlite`.** It ships with Node.js, so there is no native
module to compile. Node 22 prints an `ExperimentalWarning` for it.

**Sections fail independently.** If GitHub rejects one request, the previous
data for that section is kept, the rest is updated, and the dashboard shows a
warning. Only a failure of the main repository request aborts a sync.

**Unknown is not zero.** A section that was never fetched is `null`, shown as
"Not available", and left out of the health score.

**Star history uses `GET /repos/{owner}/{repo}/stargazers/history`.** GitHub
restricted the older stargazer list to admins and collaborators in 2026, so
paging through it no longer works for most repositories. The history endpoint
returns stars per week. RepoPulse counts back from the current total.

**Bounded requests.** Without a token GitHub allows 60 requests per hour, so
fewer pages are fetched. When a limit cuts data short, the covered period is
shown next to the numbers.

| Data | Without token | With token |
| --- | --- | --- |
| Issues and pull requests, last 91 days | newest 300 | newest 1,000 |
| Releases | newest 100 | newest 300 |
| Star history | 60 weeks | full history |

## Implementation plan

1. Typed GitHub client, SQLite storage, sync.
2. Analytics and health score as pure, tested functions.
3. API routes and exports.
4. Dashboard: overview and repository pages.
5. Tests, then verification against live GitHub data.
6. Documentation, CI and community files.
