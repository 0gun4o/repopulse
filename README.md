# RepoPulse

A self-hosted dashboard that shows open-source maintainers how their GitHub
repositories are doing: activity, contributors, issues, pull requests, releases,
downloads, star growth and a health score you can check line by line.

![Overview page with two tracked repositories, their weekly commits and health scores](docs/overview.jpg)

*Screenshot of public data from GitHub, December 30, 2026. The projects shown are
examples and have no connection to RepoPulse.*

## Features

- **Several repositories** in one overview, each with its own page
- **Issues and pull requests**: opened, merged, closed, still open, median time to close or merge
- **Contributors**: active people, newcomers, commit share, commits over 13 weeks, 52 weeks and all time
- **Growth**: star history from GitHub, plus daily records of forks, open issues and downloads
- **Releases** with download counts for releases that have uploaded files
- **Health score** with every criterion, rule and measured value on screen ([how it works](docs/HEALTH_SCORE.md))
- **Exports** as JSON, CSV and Markdown
- **JSON API** for everything the dashboard shows ([reference](docs/API.md))

RepoPulse shows only what GitHub reports. If something cannot be fetched, it
says so instead of showing a zero or an estimate.

## Installation

You need [Node.js](https://nodejs.org) 22.13 or newer. There is no database to install.

```bash
git clone https://github.com/0gun4o/repopulse.git
cd repopulse
npm ci
cp .env.example .env.local   # optional, see below
npm run build
npm start
```

Open <http://localhost:3000> and add a repository, for example `owner/name`.

Node prints an `ExperimentalWarning` about SQLite. It is expected.

## Configuration

Settings go in `.env.local`. All are optional.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GITHUB_TOKEN` | none | Raises GitHub's limit from 60 to 5,000 requests per hour and fetches longer history |
| `REPOPULSE_PASSWORD` | none | Protects the dashboard and API with a password. Required for private repositories |
| `DATABASE_PATH` | `./data/repopulse.db` | Location of the SQLite file |

### Creating a GitHub token

1. Open [the fine-grained token page](https://github.com/settings/personal-access-tokens/new).
2. Under **Repository access**, choose **Public repositories (read-only)**. No other permissions are needed.
3. Put the token in `.env.local` as `GITHUB_TOKEN=...` and restart RepoPulse.

For private repositories, select them in step 2 and grant read-only access to
**Contents**, **Issues**, **Metadata** and **Pull requests**.

The token stays on the server. It is sent to `api.github.com` and nowhere else.

## Recording history

GitHub does not report past values for forks, open issues or downloads.
RepoPulse stores one value per day, on days when a sync runs. Schedule a daily
sync to get complete charts:

```cron
0 6 * * * curl -fsS -X POST http://127.0.0.1:3000/api/sync
```

With a password, add `-u user:<password>`.

Back up the database file. The daily records in it cannot be fetched again.

## Running it on a server

`npm start` listens on `127.0.0.1` only. To make RepoPulse reachable by others,
set `REPOPULSE_PASSWORD` and put a reverse proxy with HTTPS in front. Anyone
who can open an unprotected instance can add and remove repositories and use up
your GitHub quota.

RepoPulse needs one long-running process and a persistent disk, so serverless
platforms are not suitable.

## Limits worth knowing

- Issue and pull request statistics cover items opened in the last 91 days. In
  very busy repositories the request limit cuts this short, and the page then
  shows the period that was covered.
- GitHub lists at most 100 contributors and does not count merge commits.
- Download counts cover files uploaded to GitHub releases. Source archives and
  registries such as npm or PyPI are not included.
- GitHub computes some statistics on demand. For a repository it has not looked
  at recently, you may need to refresh after a minute.

## Development

```bash
npm run dev     # development server
npm run check   # lint, types, tests and build, the same as CI
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [architecture overview](docs/ARCHITECTURE.md).

## License

[MIT](LICENSE)
