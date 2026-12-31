# API

All endpoints are under `/api` and return JSON unless noted. With
`REPOPULSE_PASSWORD` set, send HTTP Basic credentials. The user name can be anything.

Reading never calls GitHub. Only `POST` requests do.

| Method and path | Purpose |
| --- | --- |
| `GET /api/repos` | List tracked repositories |
| `POST /api/repos` | Track a repository and fetch its data |
| `GET /api/repos/{owner}/{repo}` | Full report |
| `DELETE /api/repos/{owner}/{repo}` | Stop tracking and delete the stored history |
| `POST /api/repos/{owner}/{repo}/sync` | Fetch current data |
| `GET /api/repos/{owner}/{repo}/export?format=json\|csv\|md` | Download a report |
| `POST /api/sync` | Fetch current data for all repositories |

`{owner}/{repo}` is not case-sensitive.

## GET /api/repos

Returns `{ "repos": [...] }`. Each entry has `repo`, `syncedAt`, `openIssues`,
`openPulls`, `downloads`, `health` (`score` and `rating`), `latestRelease`,
`commitActivity` and `warnings`.

## POST /api/repos

```bash
curl -X POST http://127.0.0.1:3000/api/repos \
  -H 'Content-Type: application/json' \
  -d '{"repo": "owner/name"}'
```

`repo` can also be a github.com address. Returns `201` with
`{ "repo": "owner/name" }`. Adding a tracked repository again refreshes it.

## GET /api/repos/{owner}/{repo}

| Field | Contents |
| --- | --- |
| `syncedAt` | Time of the last sync |
| `repo` | Name, description, stars, forks, watchers, dates and flags |
| `openIssues`, `openPulls` | Current totals |
| `downloads` | Downloads of files in the fetched releases |
| `health` | `score`, `rating`, `earned`, `measurable` and all `criteria` |
| `issues`, `pulls` | Counts, median hours and weekly figures for recent items |
| `workItemWindow` | Period covered by `issues` and `pulls`, and whether it was `truncated` |
| `contributors`, `contributorStats` | Commits per person, and totals without bots |
| `commitActivity` | Commits per week, last 52 weeks |
| `releases` | Releases with file and download counts |
| `starHistory` | Stars gained per week. `complete` is false when only recent weeks were fetched |
| `snapshots` | Daily records made by RepoPulse |
| `warnings` | Sections that failed in the last sync, with the reason |

`null` means the value is not available. It never means zero. The types are in
[`src/lib/types.ts`](../src/lib/types.ts) and [`src/lib/report.ts`](../src/lib/report.ts).

## POST /api/repos/{owner}/{repo}/sync

Returns `{ "repo": "owner/name", "warnings": [...] }`. `repo` is the current
name, which differs from the requested one after a rename on GitHub.

## POST /api/sync

Returns `200` with one result per repository, even if some failed:

```json
{ "results": [{ "repo": "owner/name", "ok": false, "error": "..." }] }
```

## GET /api/repos/{owner}/{repo}/export

- `json`: the full report (default)
- `csv`: one row per value, with the columns `section`, `item`, `date`, `metric`, `value`
- `md`: a readable summary with the top 20 contributors and latest 20 releases

## Errors

```json
{ "error": { "code": "github_rate_limited", "message": "..." } }
```

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_repository`, `invalid_format` | The request is wrong |
| 401 | none, plain text | The password is missing or wrong |
| 403 | `private_repository` | Private repositories need `REPOPULSE_PASSWORD` |
| 403 | `cross_site` | A browser sent the request from another website |
| 404 | `not_tracked` | RepoPulse does not track this repository |
| 404 | `github_not_found` | GitHub does not have it, or the token cannot see it |
| 429 | `github_rate_limited` | GitHub's limit is reached. See the `Retry-After` header |
| 500 | `internal` | Unexpected error, details in the server log |
| 502 | `github_bad_token`, `github_forbidden`, `github_unavailable` | GitHub refused the request or could not be reached |
