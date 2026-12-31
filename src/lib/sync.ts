import { openIssues, totalDownloads } from "./analytics";
import { findRepoById, listRepos, saveRepo } from "./db";
import {
  fetchCommitActivity,
  fetchCommunity,
  fetchContributors,
  fetchOpenPulls,
  fetchReleases,
  fetchRepo,
  fetchStarHistory,
  fetchWorkItems,
  GitHubError,
} from "./github";
import type { RepoData, SectionName, Sections } from "./types";

export class PrivateRepoError extends Error {}

const running = new Map<string, Promise<RepoData>>();

/** Fetches a repository from GitHub and stores it. Simultaneous calls for one repository share the work. */
export function syncRepo(fullName: string): Promise<RepoData> {
  const key = fullName.toLowerCase();
  const current = running.get(key);
  if (current) return current;
  const sync = runSync(fullName).finally(() => running.delete(key));
  running.set(key, sync);
  return sync;
}

async function runSync(requestedName: string): Promise<RepoData> {
  const now = new Date();
  const repo = await fetchRepo(requestedName);
  if (repo.isPrivate && !process.env.REPOPULSE_PASSWORD) {
    throw new PrivateRepoError("Set REPOPULSE_PASSWORD on the server before adding private repositories.");
  }

  const previous = findRepoById(repo.id)?.data;
  const warnings: RepoData["warnings"] = [];
  const load = async <K extends SectionName>(section: K, value: Promise<Sections[K]>): Promise<Sections[K]> => {
    try {
      return await value;
    } catch (error) {
      if (!(error instanceof GitHubError)) throw error;
      const kept = previous?.[section] ?? null;
      warnings.push({
        section,
        message: kept === null ? error.message : `${error.message} Showing data from an earlier sync.`,
      });
      return kept;
    }
  };

  const name = repo.fullName;
  const [openPulls, community, commitActivity, contributors, workItems, releases, starHistory] = await Promise.all([
    load("openPulls", fetchOpenPulls(name)),
    load("community", fetchCommunity(name)),
    load("commitActivity", fetchCommitActivity(name)),
    load("contributors", fetchContributors(name)),
    load("workItems", fetchWorkItems(name, now)),
    load("releases", fetchReleases(name)),
    load("starHistory", fetchStarHistory(name)),
  ]);

  const data: RepoData = {
    repo,
    openPulls,
    community,
    commitActivity,
    contributors,
    workItems,
    releases,
    starHistory,
    warnings,
  };
  // A snapshot is a dated fact, so a section that failed today must not contribute an older value.
  const failed = new Set(warnings.map((warning) => warning.section));
  saveRepo(
    data,
    {
      date: now.toISOString().slice(0, 10),
      stars: repo.stars,
      forks: repo.forks,
      watchers: repo.watchers,
      openIssues: failed.has("openPulls") ? null : openIssues(data),
      openPulls: failed.has("openPulls") ? null : openPulls,
      downloads: failed.has("releases") ? null : totalDownloads(data),
    },
    now.toISOString(),
  );
  return data;
}

export interface SyncResult {
  repo: string;
  ok: boolean;
  error?: string;
}

/** Syncs every tracked repository, one after another as GitHub recommends. */
export async function syncAll(): Promise<SyncResult[]> {
  const results: SyncResult[] = [];
  let limited: string | undefined;
  for (const { data } of listRepos()) {
    const repo = data.repo.fullName;
    if (limited) {
      results.push({ repo, ok: false, error: limited });
      continue;
    }
    try {
      await syncRepo(repo);
      results.push({ repo, ok: true });
    } catch (error) {
      if (!(error instanceof GitHubError || error instanceof PrivateRepoError)) throw error;
      if (error instanceof GitHubError && error.kind === "rate_limited") limited = error.message;
      results.push({ repo, ok: false, error: error.message });
    }
  }
  return results;
}
