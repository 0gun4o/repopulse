import type { Contributor, RepoData, StarHistory, WorkItem, WorkItemWindow } from "./types";

const HOUR_MS = 3_600_000;
const WEEK_MS = 7 * 24 * HOUR_MS;

export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** GitHub's issue count includes pull requests, so subtract them. */
export function openIssues({ repo, openPulls }: Pick<RepoData, "repo" | "openPulls">): number | null {
  return openPulls === null ? null : Math.max(0, repo.openIssuesAndPulls - openPulls);
}

/** Null when no release has a downloadable asset, because GitHub then has nothing to count. */
export function totalDownloads({ releases }: Pick<RepoData, "releases">): number | null {
  if (!releases?.items.some((release) => release.assetCount > 0)) return null;
  return sum(releases.items.map((release) => release.downloads));
}

export interface WorkItemStats {
  opened: number;
  open: number;
  merged: number;
  closedUnmerged: number;
  medianHoursToClose: number | null;
  medianHoursToMerge: number | null;
  /** Items by the week they were opened and their state at sync time, oldest first. */
  weeks: { week: string; merged: number; closedUnmerged: number; open: number }[];
}

const hoursBetween = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / HOUR_MS;

const count = (items: WorkItem[]) => {
  const merged = items.filter((item) => item.mergedAt).length;
  const open = items.filter((item) => !item.closedAt).length;
  return { merged, open, closedUnmerged: items.length - merged - open };
};

export function workItemStats(window: WorkItemWindow, kind: WorkItem["kind"], syncedAt: string): WorkItemStats {
  const items = window.items.filter((item) => item.kind === kind);
  const end = Date.parse(syncedAt);
  const since = Date.parse(window.since);
  const weeks: WorkItemStats["weeks"] = [];
  // Count back from the sync in whole weeks. A week that is only partly covered is left out.
  for (let start = end - WEEK_MS; start >= since; start -= WEEK_MS) {
    const inWeek = items.filter((item) => {
      const created = Date.parse(item.createdAt);
      return created >= start && created < start + WEEK_MS;
    });
    weeks.unshift({ week: new Date(start).toISOString().slice(0, 10), ...count(inWeek) });
  }
  return {
    opened: items.length,
    ...count(items),
    medianHoursToClose: median(items.flatMap((i) => (i.closedAt ? hoursBetween(i.createdAt, i.closedAt) : []))),
    medianHoursToMerge: median(items.flatMap((i) => (i.mergedAt ? hoursBetween(i.createdAt, i.mergedAt) : []))),
    weeks,
  };
}

export const commitsInLast = (contributor: Contributor, weeks: number) =>
  sum(contributor.recentWeeks.slice(-weeks));

export interface ContributorStats {
  /** People, not bots, with a commit in the last 13 weeks. */
  active: number;
  /** People whose first commit was in the last 13 weeks. */
  newcomers: number;
  /** Share (0 to 1) of the last 52 weeks' commits made by the busiest person. Null without commits. */
  topShare: number | null;
  activePerWeek: number[];
}

export function contributorStats(contributors: Contributor[]): ContributorStats {
  const people = contributors.filter((contributor) => !contributor.isBot);
  const yearly = people.map((person) => commitsInLast(person, 52));
  const total = sum(yearly);
  const active = people.filter((person) => commitsInLast(person, 13) > 0);
  const weekCount = Math.max(0, ...people.map((person) => person.recentWeeks.length));
  return {
    active: active.length,
    newcomers: active.filter((person) => commitsInLast(person, 13) === person.totalCommits).length,
    topShare: total === 0 ? null : Math.max(...yearly) / total,
    activePerWeek: Array.from(
      { length: weekCount },
      (_, week) => people.filter((person) => (person.recentWeeks[week] ?? 0) > 0).length,
    ),
  };
}

/** Star total at the end of each week, counted back from the current total. */
export function cumulativeStars(history: StarHistory, currentStars: number): { date: string; value: number }[] {
  let total = currentStars;
  return history.weeks
    .toReversed()
    .map(({ week, count: gained }) => {
      const point = { date: week, value: Math.max(0, total) };
      total -= gained;
      return point;
    })
    .reverse();
}
