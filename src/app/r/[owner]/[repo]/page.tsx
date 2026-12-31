import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { RepoActions } from "@/components/actions";
import { Chart, type Row, type Series } from "@/components/charts";
import { Empty, Panel, Rating, Stat } from "@/components/ui";
import { commitsInLast, cumulativeStars, sum, type WorkItemStats } from "@/lib/analytics";
import { findRepo } from "@/lib/db";
import { formatCompact, formatDate, formatDateTime, formatHours, formatNumber } from "@/lib/format";
import type { RepoParams } from "@/lib/http";
import { buildReport, type Report } from "@/lib/report";
import type { Snapshot } from "@/lib/types";

export const dynamic = "force-dynamic";

const MERGED: Series = { label: "Merged", color: "var(--color-series-1)" };
const CLOSED: Series = { label: "Closed", color: "var(--color-series-2)" };
const OPEN: Series = { label: "Still open", color: "var(--color-series-3)" };

const blue = (label: string): Series => ({ label, color: "var(--color-series-1)" });

export async function generateMetadata({ params }: RepoParams): Promise<Metadata> {
  const { owner, repo } = await params;
  return { title: `${owner}/${repo}` };
}

export default async function RepoPage({ params }: RepoParams) {
  const { owner, repo: name } = await params;
  const stored = findRepo(`${owner}/${name}`);
  if (!stored) notFound();
  const report = buildReport(stored);
  const { repo } = report;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">
            <a href={repo.url} className="hover:underline">
              {repo.fullName}
            </a>
          </h1>
          {repo.description && <p className="mt-1 max-w-2xl text-muted">{repo.description}</p>}
          <p className="mt-2 text-sm text-muted">
            {[
              repo.isArchived && "Archived",
              repo.isPrivate && "Private",
              repo.isFork && "Fork",
              repo.language,
              `Created ${formatDate(repo.createdAt)}`,
              `Synced ${formatDateTime(report.syncedAt)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <RepoActions fullName={repo.fullName} />
      </div>

      {report.warnings.length > 0 && (
        <div role="status" className="rounded-md border border-warning/50 px-4 py-3 text-sm">
          <p className="font-medium">⚠ Some data could not be updated</p>
          <ul className="mt-1 space-y-0.5 text-muted">
            {report.warnings.map(({ section, message }) => (
              <li key={section}>
                {SECTION_LABELS[section]}: {message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-lg border border-line bg-surface p-4 sm:grid-cols-3 sm:p-5 lg:grid-cols-6">
        <Stat label="Stars" value={formatCompact(repo.stars)} />
        <Stat label="Forks" value={formatCompact(repo.forks)} />
        <Stat label="Watchers" value={formatCompact(repo.watchers)} />
        <Stat label="Open issues" value={formatCompact(report.openIssues)} />
        <Stat label="Open pull requests" value={formatCompact(report.openPulls)} />
        <Stat
          label="Release downloads"
          value={formatCompact(report.downloads)}
          detail={report.releases?.truncated ? `Newest ${report.releases.items.length} releases` : undefined}
        />
      </dl>

      <HealthPanel health={report.health} />
      <div className="grid gap-6 lg:grid-cols-2">
        <StarsPanel report={report} />
        <CommitsPanel report={report} />
        <WorkItemsPanel title="Pull requests" stats={report.pulls} window={report.workItemWindow} series={[MERGED, CLOSED, OPEN]} />
        <WorkItemsPanel title="Issues" stats={report.issues} window={report.workItemWindow} series={[CLOSED, OPEN]} />
      </div>
      <ContributorsPanel report={report} />
      <ReleasesPanel report={report} />
      <HistoryPanel snapshots={report.snapshots} />
    </div>
  );
}

const SECTION_LABELS: Record<Report["warnings"][number]["section"], string> = {
  openPulls: "Open pull requests",
  community: "Community files",
  commitActivity: "Commit activity",
  contributors: "Contributors",
  workItems: "Issues and pull requests",
  releases: "Releases",
  starHistory: "Star history",
};

function HealthPanel({ health }: { health: Report["health"] }) {
  return (
    <Panel title="Health score">
      <div className="grid gap-6 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <div>
          <p className="text-5xl font-semibold">{health.score ?? "–"}</p>
          <p className="mt-2">
            <Rating rating={health.rating} />
          </p>
          <p className="mt-2 text-sm text-muted">
            {health.earned} of {health.measurable} measurable points, scaled to 100. Criteria that cannot be measured are
            left out.
          </p>
        </div>
        <ul className="divide-y divide-line">
          {health.criteria.map((criterion) => (
            <li key={criterion.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-medium">{criterion.label}</h3>
                <p className="whitespace-nowrap text-sm">
                  {criterion.points === null ? (
                    <span className="text-muted">Not measured</span>
                  ) : (
                    `${criterion.points} / ${criterion.maxPoints}`
                  )}
                </p>
              </div>
              {criterion.points !== null && (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-accent/20" aria-hidden="true">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(criterion.points / criterion.maxPoints) * 100}%` }} />
                </div>
              )}
              <p className="mt-1.5 text-sm">{criterion.finding}</p>
              <p className="mt-0.5 text-sm text-muted">{criterion.rule}</p>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

function StarsPanel({ report: { starHistory, repo } }: { report: Report }) {
  if (!starHistory?.weeks.length) {
    return (
      <Panel title="Star growth">
        <Empty>Star history is not available.</Empty>
      </Panel>
    );
  }
  const rows: Row[] = cumulativeStars(starHistory, repo.stars).map(({ date, value }) => ({ date, values: [value] }));
  const recent = sum(starHistory.weeks.slice(-13).map((week) => week.count));
  return (
    <Panel
      title="Star growth"
      note={`${formatNumber(recent)} stars gained in the last 13 weeks.${starHistory.complete ? "" : ` Showing the last ${rows.length} weeks.`}`}
    >
      <Chart kind="line" label="Total stars by week" rows={rows} series={[blue("stars")]} datePrefix="Week of" zoom={!starHistory.complete} />
    </Panel>
  );
}

function CommitsPanel({ report: { commitActivity } }: { report: Report }) {
  if (!commitActivity?.length) {
    return (
      <Panel title="Commits">
        <Empty>Commit activity is not available.</Empty>
      </Panel>
    );
  }
  const total = sum(commitActivity.map((week) => week.count));
  return (
    <Panel title="Commits" note={`${formatNumber(total)} commits on the default branch in the last ${commitActivity.length} weeks.`}>
      <Chart
        kind="bars"
        label="Commits per week"
        rows={commitActivity.map(({ week, count }) => ({ date: week, values: [count] }))}
        series={[blue("commits")]}
        datePrefix="Week of"
      />
    </Panel>
  );
}

function WorkItemsPanel({
  title,
  stats,
  window,
  series,
}: {
  title: string;
  stats: WorkItemStats | null;
  window: Report["workItemWindow"];
  series: Series[];
}) {
  if (!stats || !window) {
    return (
      <Panel title={title}>
        <Empty>This data is not available.</Empty>
      </Panel>
    );
  }
  const hasMerged = series.includes(MERGED);
  const period = window.truncated
    ? `Opened since ${formatDate(window.since)}. Older ones were not read because of the request limit.`
    : "Opened in the last 13 weeks, by current state.";
  return (
    <Panel title={title} note={period}>
      <dl className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Opened" value={formatNumber(stats.opened)} />
        <Stat label={hasMerged ? "Merged" : "Closed"} value={formatNumber(hasMerged ? stats.merged : stats.closedUnmerged)} />
        <Stat label="Still open" value={formatNumber(stats.open)} />
        <Stat label={hasMerged ? "Median to merge" : "Median to close"} value={formatHours(hasMerged ? stats.medianHoursToMerge : stats.medianHoursToClose)} />
      </dl>
      {stats.opened === 0 ? (
        <Empty>None opened in this period.</Empty>
      ) : stats.weeks.length < 2 ? (
        <Empty>The covered period is too short for a weekly chart.</Empty>
      ) : (
        <Chart
          kind="bars"
          label={`${title} opened per week`}
          rows={stats.weeks.map(({ week, merged, closedUnmerged, open }) => ({
            date: week,
            values: hasMerged ? [merged, closedUnmerged, open] : [closedUnmerged, open],
          }))}
          series={series}
          datePrefix="Week from"
        />
      )}
    </Panel>
  );
}

function ContributorsPanel({ report: { contributors, contributorStats: stats, commitActivity } }: { report: Report }) {
  if (!contributors || !stats) {
    return (
      <Panel title="Contributors">
        <Empty>Contributor statistics are not available.</Empty>
      </Panel>
    );
  }
  const shown = contributors
    .toSorted((a, b) => commitsInLast(b, 13) - commitsInLast(a, 13) || commitsInLast(b, 52) - commitsInLast(a, 52))
    .slice(0, 15);
  // Both statistics cover the same weeks, so the commit chart supplies the dates.
  const weeks = (commitActivity ?? []).slice(-stats.activePerWeek.length);
  const offset = stats.activePerWeek.length - weeks.length;
  return (
    <Panel title="Contributors" note="GitHub reports up to 100 contributors with the most commits. Merge commits are not counted.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <dl className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Stat label="Active" value={formatNumber(stats.active)} detail="Last 13 weeks, without bots" />
            <Stat label="New" value={formatNumber(stats.newcomers)} detail="First commit in the last 13 weeks" />
            <Stat
              label="Busiest person"
              value={stats.topShare === null ? "–" : `${Math.round(stats.topShare * 100)}%`}
              detail="Share of commits, last 52 weeks"
            />
          </dl>
          {weeks.length > 1 && (
            <Chart
              kind="bars"
              label="People committing per week"
              rows={weeks.map(({ week }, index) => ({ date: week, values: [stats.activePerWeek[index + offset] ?? 0] }))}
              series={[blue("people committing")]}
              datePrefix="Week of"
            />
          )}
        </div>
        {shown.length === 0 ? (
          <Empty>GitHub reports no contributors.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="pb-2 text-left font-normal">Commits by contributor</th>
                  <th className="pb-2 pl-3 text-right font-normal">13 weeks</th>
                  <th className="pb-2 pl-3 text-right font-normal">52 weeks</th>
                  <th className="pb-2 pl-3 text-right font-normal">All time</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {shown.map((person) => (
                  <tr key={person.login} className="border-t border-line">
                    <td className="py-1.5">
                      <a href={person.url} className="flex items-center gap-2 hover:underline">
                        <Image src={person.avatarUrl} alt="" width={20} height={20} unoptimized className="rounded-full" />
                        {person.login}
                        {person.isBot && !person.login.endsWith("[bot]") && <span className="text-muted">bot</span>}
                      </a>
                    </td>
                    <td className="pl-3 text-right">{formatNumber(commitsInLast(person, 13))}</td>
                    <td className="pl-3 text-right">{formatNumber(commitsInLast(person, 52))}</td>
                    <td className="pl-3 text-right">{formatNumber(person.totalCommits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}

function ReleasesPanel({ report: { releases, downloads } }: { report: Report }) {
  if (!releases?.items.length) {
    return (
      <Panel title="Releases">
        <Empty>{releases ? "This repository has no published GitHub releases." : "Releases are not available."}</Empty>
      </Panel>
    );
  }
  const shown = releases.items.slice(0, 20);
  const amount = `${releases.truncated ? "The newest " : ""}${formatNumber(releases.items.length)} ${releases.items.length === 1 ? "release" : "releases"}`;
  return (
    <Panel
      title="Releases"
      note={
        downloads === null
          ? `${amount}. No download counts, because none of them has uploaded files.`
          : `${amount} with ${formatNumber(downloads)} downloads of uploaded files. Source archives and package registries are not counted.`
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted">
            <tr>
              <th className="pb-2 text-left font-normal">Release</th>
              <th className="pb-2 pl-3 text-left font-normal">Published</th>
              <th className="pb-2 pl-3 text-right font-normal">Files</th>
              <th className="pb-2 pl-3 text-right font-normal">Downloads</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {shown.map((release) => (
              <tr key={release.url} className="border-t border-line">
                <td className="py-1.5">
                  <a href={release.url} className="hover:underline">
                    {release.name}
                  </a>
                  {release.isPrerelease && <span className="ml-2 text-muted">Pre-release</span>}
                </td>
                <td className="whitespace-nowrap pl-3">{formatDate(release.publishedAt)}</td>
                <td className="pl-3 text-right">{formatNumber(release.assetCount)}</td>
                <td className="pl-3 text-right">{release.assetCount ? formatNumber(release.downloads) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {releases.items.length > shown.length && (
        <p className="mt-3 text-sm text-muted">Showing the newest {shown.length}. The JSON and CSV exports contain all {formatNumber(releases.items.length)}.</p>
      )}
    </Panel>
  );
}

function HistoryPanel({ snapshots }: { snapshots: Snapshot[] }) {
  const metrics = (
    [
      ["Forks", "forks"],
      ["Open issues", "openIssues"],
      ["Release downloads", "downloads"],
    ] as const
  ).flatMap(([label, key]) => {
    const rows = snapshots.flatMap((snapshot): Row[] => {
      const value = snapshot[key];
      return value === null ? [] : [{ date: snapshot.date, values: [value] }];
    });
    return rows.length > 1 ? [{ label, rows }] : [];
  });
  return (
    <Panel title="Recorded history" note="GitHub only reports the current value of these numbers. RepoPulse records one value per day when it syncs.">
      {metrics.length === 0 ? (
        <Empty>Charts appear after syncs on at least two different days.</Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {metrics.map(({ label, rows }) => (
            <div key={label} className="min-w-0">
              <h3 className="mb-2 text-sm font-medium">{label}</h3>
              <Chart kind="line" label={`${label} by day`} rows={rows} series={[blue(label.toLowerCase())]} zoom />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
