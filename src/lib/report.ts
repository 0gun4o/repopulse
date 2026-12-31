import { contributorStats, openIssues, totalDownloads, workItemStats } from "./analytics";
import { listSnapshots } from "./db";
import { healthScore } from "./health";
import type { StoredRepo } from "./types";

/** Everything RepoPulse knows about one repository. Used by the API, the exports and the pages. */
export function buildReport({ data, syncedAt }: StoredRepo) {
  const { workItems, contributors } = data;
  return {
    syncedAt,
    repo: data.repo,
    openIssues: openIssues(data),
    openPulls: data.openPulls,
    downloads: totalDownloads(data),
    health: healthScore(data, syncedAt),
    issues: workItems && workItemStats(workItems, "issue", syncedAt),
    pulls: workItems && workItemStats(workItems, "pull", syncedAt),
    workItemWindow: workItems && { since: workItems.since, truncated: workItems.truncated },
    contributorStats: contributors && contributorStats(contributors),
    contributors,
    commitActivity: data.commitActivity,
    releases: data.releases,
    starHistory: data.starHistory,
    snapshots: listSnapshots(data.repo.id),
    warnings: data.warnings,
  };
}

export type Report = ReturnType<typeof buildReport>;

/** The short form used for lists. */
export function buildSummary({ data, syncedAt }: StoredRepo) {
  const { score, rating } = healthScore(data, syncedAt);
  return {
    syncedAt,
    repo: data.repo,
    openIssues: openIssues(data),
    openPulls: data.openPulls,
    downloads: totalDownloads(data),
    health: { score, rating },
    latestRelease: data.releases?.items[0] ?? null,
    commitActivity: data.commitActivity,
    warnings: data.warnings,
  };
}
