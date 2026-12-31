import { commitsInLast } from "./analytics";
import { formatDate, formatDateTime, formatHours, formatNumber } from "./format";
import type { Report } from "./report";

type Cell = string | number | null;

function csvCell(value: Cell): string {
  if (value === null) return "";
  let text = String(value);
  // Spreadsheets run cells that start with these characters as formulas.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** One row per value, so a single file can hold every section. */
export function toCsv(report: Report): string {
  const rows: Cell[][] = [["section", "item", "date", "metric", "value"]];
  const add = (section: string, item: Cell, date: Cell, values: Record<string, Cell>) => {
    for (const [metric, value] of Object.entries(values)) rows.push([section, item, date, metric, value]);
  };
  const { repo, health } = report;

  add("summary", repo.fullName, report.syncedAt, {
    stars: repo.stars,
    forks: repo.forks,
    watchers: repo.watchers,
    open_issues: report.openIssues,
    open_pull_requests: report.openPulls,
    release_downloads: report.downloads,
    health_score: health.score,
  });
  for (const criterion of health.criteria) {
    add("health", criterion.label, report.syncedAt, { points: criterion.points, max_points: criterion.maxPoints });
  }
  for (const [section, stats] of [["issues", report.issues], ["pull_requests", report.pulls]] as const) {
    if (!stats) continue;
    add(section, "recent", report.workItemWindow!.since, {
      opened: stats.opened,
      merged: stats.merged,
      closed_unmerged: stats.closedUnmerged,
      still_open: stats.open,
      median_hours_to_close: stats.medianHoursToClose,
      median_hours_to_merge: stats.medianHoursToMerge,
    });
  }
  for (const person of report.contributors ?? []) {
    add("contributors", person.login, null, {
      commits_total: person.totalCommits,
      commits_52_weeks: commitsInLast(person, 52),
      commits_13_weeks: commitsInLast(person, 13),
    });
  }
  for (const week of report.commitActivity ?? []) add("commits", null, week.week, { commits: week.count });
  for (const week of report.starHistory?.weeks ?? []) add("stars", null, week.week, { stars_gained: week.count });
  for (const release of report.releases?.items ?? []) {
    add("releases", release.tag, release.publishedAt, { downloads: release.assetCount ? release.downloads : null });
  }
  for (const { date, ...values } of report.snapshots) add("snapshots", null, date, values);

  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Repository text is written by strangers, so keep it from breaking out of its table cell or adding markup. */
const md = (text: string) => text.replace(/\s+/g, " ").replace(/[\\`*_[\]<>|#!~]/g, "\\$&");

const table = (header: string[], rows: string[][]) =>
  [header, header.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");

export function toMarkdown(report: Report): string {
  const { repo, health, contributorStats: people } = report;
  const parts = [
    `# ${md(repo.fullName)}`,
    repo.description && md(repo.description),
    `Data synced from GitHub on ${formatDateTime(report.syncedAt)}.`,
    report.warnings.length > 0 &&
      `Incomplete data:\n\n${report.warnings.map(({ section, message }) => `- ${section}: ${message}`).join("\n")}`,
    "## Overview",
    table(
      ["Metric", "Value"],
      [
        ["Stars", formatNumber(repo.stars)],
        ["Forks", formatNumber(repo.forks)],
        ["Watchers", formatNumber(repo.watchers)],
        ["Open issues", formatNumber(report.openIssues)],
        ["Open pull requests", formatNumber(report.openPulls)],
        ["Release downloads", formatNumber(report.downloads)],
      ],
    ),
    `## Health: ${health.score === null ? health.rating : `${health.score}/100 (${health.rating})`}`,
    `${health.earned} of ${health.measurable} measurable points.`,
    table(
      ["Criterion", "Points", "Finding"],
      health.criteria.map((c) => [c.label, `${c.points ?? "Not measured"} / ${c.maxPoints}`, c.finding]),
    ),
  ];

  if (report.issues && report.pulls) {
    const { since, truncated } = report.workItemWindow!;
    parts.push(
      "## Issues and pull requests",
      `Opened since ${formatDate(since)}${truncated ? " (request limit reached)" : ""}.`,
      table(
        ["", "Opened", "Merged", "Closed", "Still open", "Median time to close"],
        [["Issues", report.issues], ["Pull requests", report.pulls]].map(([label, stats]) => {
          const s = stats as NonNullable<Report["issues"]>;
          return [
            label as string,
            formatNumber(s.opened),
            label === "Issues" ? "–" : formatNumber(s.merged),
            formatNumber(s.closedUnmerged),
            formatNumber(s.open),
            formatHours(s.medianHoursToClose),
          ];
        }),
      ),
    );
  }
  if (report.contributors && people) {
    parts.push(
      "## Contributors",
      `${people.active} active and ${people.newcomers} new in the last 13 weeks.`,
      table(
        ["Contributor", "Last 13 weeks", "Last 52 weeks", "All time"],
        report.contributors
          .slice(0, 20)
          .map((person) => [
            md(person.login),
            formatNumber(commitsInLast(person, 13)),
            formatNumber(commitsInLast(person, 52)),
            formatNumber(person.totalCommits),
          ]),
      ),
    );
  }
  if (report.releases?.items.length) {
    parts.push(
      "## Latest releases",
      table(
        ["Release", "Published", "Downloads"],
        report.releases.items
          .slice(0, 20)
          .map((release) => [
            md(release.tag),
            formatDate(release.publishedAt),
            formatNumber(release.assetCount ? release.downloads : null),
          ]),
      ),
    );
  }
  return parts.filter(Boolean).join("\n\n") + "\n";
}
