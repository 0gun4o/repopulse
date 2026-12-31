# Contributing

Bug reports, ideas and pull requests are welcome. For larger changes, please
open an issue first so nobody builds something that does not fit.

## Setup

You need Node.js 22.13 or newer.

```bash
npm ci
npm run dev
```

A GitHub token is optional, but without one you can only sync a few
repositories per hour. The [README](README.md#creating-a-github-token) explains
how to create one.

Tests do not need a token or network access.

## Before you open a pull request

```bash
npm run check
```

This runs the linter, type check, tests and build, the same as CI.

- Keep each pull request to one topic.
- Add a test for changed behaviour.
- Update the documentation if users will notice the change, and add a line to
  [CHANGELOG.md](CHANGELOG.md).

## Where things are

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) describes the modules. Common tasks:

| Task | Files |
| --- | --- |
| Fetch something new from GitHub | `src/lib/github.ts`, `types.ts`, `sync.ts` |
| Add a statistic | `src/lib/analytics.ts`, then `report.ts` |
| Change the health score | `src/lib/health.ts` and `docs/HEALTH_SCORE.md` |
| Change an export | `src/lib/export.ts` |
| Change the dashboard | `src/app/`, `src/components/` |

## Principles

1. **Never invent data.** A missing value is `null` and shown as not available.
   No sample data in the application. Test input lives in `tests/`.
2. **Say what a number covers.** If a request limit shortens the period, show it.
3. **Watch the request count.** One sync must stay practical with GitHub's limit
   of 60 requests per hour without a token.
4. **Few dependencies.** Check what Node.js, React and the browser offer first.

By contributing, you agree that your work is released under the [MIT license](LICENSE)
and that you follow the [code of conduct](CODE_OF_CONDUCT.md).
