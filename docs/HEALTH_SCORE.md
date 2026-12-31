# Health score

The score is a quick summary of maintenance signals that GitHub can report. It
does not measure code quality, security or usefulness. The code is in
[`src/lib/health.ts`](../src/lib/health.ts).

| Criterion | Points | Rule |
| --- | --- | --- |
| Community files | 25 | README 5, license 5, contributing guide 5, code of conduct 4, issue template 3, pull request template 3 |
| Commit activity | 20 | Share of the last 13 full weeks with at least one commit |
| Release recency | 10 | Full points up to 90 days after the latest release, falling evenly to 0 at 365 days. No releases: 0 |
| Issue handling | 15 | Share of recent issues that are closed. Full points at 60% |
| Pull request handling | 15 | Share of recent pull requests that are merged or closed. Full points at 80% |
| Contributor diversity | 15 | Full points if the busiest person made at most 50% of the last 52 weeks' commits, falling evenly to 0 at 100% |

**Score** = points earned ÷ points that could be measured × 100, rounded.

| Score | Rating |
| --- | --- |
| 80 to 100 | Strong |
| 60 to 79 | Good |
| 40 to 59 | Fair |
| 0 to 39 | Needs attention |

## Details

- A criterion that cannot be measured is left out of both sides of the
  division. With fewer than 50 measurable points there is no score.
- "Recent" means opened in the last 91 days, or in the shorter period shown on
  the page when the request limit was reached.
- Issues and pull requests from the last 7 days are ignored, because there was
  little time to handle them. At least 5 older ones are needed.
- Bots are ignored for contributor diversity.
- Files inherited from an owner's `.github` repository count.

## Known weaknesses

- The weights and thresholds are judgement calls, not the result of research.
- A finished project that needs no changes scores low on activity and releases.
- A project that publishes only to a package registry gets no release points.
- Closing issues without solving them raises the score.
- Diversity uses the 100 contributors with the most commits of all time.
