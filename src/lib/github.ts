import type {
  CommunityFiles,
  Contributor,
  RepoInfo,
  Release,
  ReleaseList,
  StarHistory,
  WeekCount,
  WorkItem,
  WorkItemWindow,
} from "./types";

const API = "https://api.github.com";
const TIMEOUT_MS = 20_000;
const DAY_MS = 86_400_000;

/** 13 full weeks. */
export const WINDOW_DAYS = 91;

export type GitHubErrorKind =
  | "not_found"
  | "rate_limited"
  | "bad_token"
  | "forbidden"
  | "pending"
  | "unavailable";

export class GitHubError extends Error {
  constructor(
    readonly kind: GitHubErrorKind,
    message: string,
    readonly retryAt?: Date,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

const token = () => process.env.GITHUB_TOKEN?.trim() || undefined;

/** Page limits keep one sync well inside GitHub's hourly quota (60 without a token, 5,000 with one). */
const pageLimits = () =>
  token() ? { items: 10, releases: 3, stars: 100 } : { items: 3, releases: 1, stars: 2 };

function toError(response: Response): GitHubError {
  const { status, headers } = response;
  const retryAfter = Number(headers.get("retry-after"));
  if (
    (status === 403 || status === 429) &&
    (status === 429 || retryAfter > 0 || headers.get("x-ratelimit-remaining") === "0")
  ) {
    const reset = Number(headers.get("x-ratelimit-reset")) * 1000;
    const retryAt = new Date(retryAfter > 0 ? Date.now() + retryAfter * 1000 : reset || Date.now() + 60_000);
    const hint = token() ? "" : " Set GITHUB_TOKEN to raise the limit.";
    return new GitHubError(
      "rate_limited",
      `GitHub API rate limit reached. Try again after ${retryAt.toISOString().slice(11, 16)} UTC.${hint}`,
      retryAt,
    );
  }
  if (status === 401) {
    return new GitHubError("bad_token", "GitHub rejected the token. Check GITHUB_TOKEN on the server.");
  }
  if (status === 403) {
    return new GitHubError("forbidden", "GitHub denied access. The token may be missing a permission.");
  }
  if (status === 404 || status === 410 || status === 451) {
    return new GitHubError("not_found", "Not found on GitHub, or not visible to the configured token.");
  }
  return new GitHubError("unavailable", `GitHub returned HTTP ${status}.`);
}

async function request(pathOrUrl: string): Promise<Response> {
  const url = new URL(pathOrUrl, API);
  // Pagination links come from the response, so make sure the token only ever goes to GitHub.
  if (url.origin !== API) throw new GitHubError("unavailable", "GitHub returned an unexpected link.");

  const auth = token();
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "RepoPulse",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(auth && { Authorization: `Bearer ${auth}` }),
      },
    });
  } catch {
    throw new GitHubError("unavailable", "Could not reach GitHub. Check the server's network connection.");
  }
  if (!response.ok) throw toError(response);
  return response;
}

async function getJson<T>(path: string): Promise<T> {
  return (await request(path)).json() as Promise<T>;
}

function linkTo(response: Response, rel: "next" | "last"): string | undefined {
  return response.headers.get("link")?.match(new RegExp(`<([^>]+)>;\\s*rel="${rel}"`))?.[1];
}

/** Follows "next" links until there are none, `maxPages` is reached or `stop` returns true. */
async function getPages<T>(path: string, maxPages: number, stop?: (page: T[]) => boolean) {
  const rows: T[] = [];
  let next: string | undefined = path;
  for (let page = 0; next && page < maxPages; page++) {
    const response = await request(next);
    const body = (await response.json()) as T[];
    rows.push(...body);
    next = stop?.(body) ? undefined : linkTo(response, "next");
  }
  return { rows, truncated: next !== undefined };
}

/** GitHub answers 202 while it computes statistics in the background. */
async function getStats<T>(path: string, retryDelayMs = 2_000): Promise<T[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
    const response = await request(path);
    if (response.status === 204) return [];
    if (response.status !== 202) return (await response.json()) as T[];
  }
  throw new GitHubError("pending", "GitHub is still computing these statistics. Refresh in a minute.");
}

const toDate = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString().slice(0, 10);

interface ApiRepo {
  id: number;
  full_name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  private: boolean;
  archived: boolean;
  fork: boolean;
  created_at: string;
  pushed_at: string | null;
  stargazers_count: number;
  forks_count: number;
  subscribers_count: number;
  open_issues_count: number;
}

export async function fetchRepo(fullName: string): Promise<RepoInfo> {
  const repo = await getJson<ApiRepo>(`/repos/${fullName}`);
  return {
    id: repo.id,
    fullName: repo.full_name,
    description: repo.description,
    url: repo.html_url,
    homepage: repo.homepage || null,
    language: repo.language,
    topics: repo.topics ?? [],
    isPrivate: repo.private,
    isArchived: repo.archived,
    isFork: repo.fork,
    createdAt: repo.created_at,
    pushedAt: repo.pushed_at,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    watchers: repo.subscribers_count,
    openIssuesAndPulls: repo.open_issues_count,
  };
}

/** With one result per page, the number of the last page is the total. */
export async function fetchOpenPulls(fullName: string): Promise<number> {
  const response = await request(`/repos/${fullName}/pulls?state=open&per_page=1`);
  const last = linkTo(response, "last");
  if (last) return Number(new URL(last).searchParams.get("page"));
  return ((await response.json()) as unknown[]).length;
}

export async function fetchCommunity(fullName: string): Promise<CommunityFiles> {
  const { files } = await getJson<{ files: Record<string, unknown> }>(`/repos/${fullName}/community/profile`);
  return {
    readme: Boolean(files.readme),
    license: Boolean(files.license),
    contributing: Boolean(files.contributing),
    codeOfConduct: Boolean(files.code_of_conduct ?? files.code_of_conduct_file),
    issueTemplate: Boolean(files.issue_template) || (await hasIssueTemplateFolder(fullName)),
    pullRequestTemplate: Boolean(files.pull_request_template),
  };
}

/** The community profile misses template folders, so look in the repository and in the owner's defaults. */
async function hasIssueTemplateFolder(fullName: string): Promise<boolean> {
  for (const repo of [fullName, `${fullName.split("/")[0]}/.github`]) {
    try {
      await request(`/repos/${repo}/contents/.github/ISSUE_TEMPLATE`);
      return true;
    } catch (error) {
      if (!(error instanceof GitHubError && error.kind === "not_found")) throw error;
    }
  }
  return false;
}

export async function fetchCommitActivity(fullName: string): Promise<WeekCount[]> {
  const weeks = await getStats<{ week: number; total: number }>(`/repos/${fullName}/stats/commit_activity`);
  return weeks.map(({ week, total }) => ({ week: toDate(week), count: total }));
}

interface ApiContributor {
  author: { login: string; html_url: string; avatar_url: string; type: string } | null;
  total: number;
  weeks: { w: number; c: number }[];
}

/** GitHub reports the 100 most active contributors and leaves out merge commits. */
export async function fetchContributors(fullName: string): Promise<Contributor[]> {
  const rows = await getStats<ApiContributor>(`/repos/${fullName}/stats/contributors`);
  return rows
    .flatMap(({ author, total, weeks }) => {
      const active = weeks.filter((week) => week.c > 0);
      const first = active[0];
      const last = active.at(-1);
      if (!author || !first || !last) return [];
      return {
        login: author.login,
        url: author.html_url,
        avatarUrl: author.avatar_url,
        isBot: author.type === "Bot",
        totalCommits: total,
        firstWeek: toDate(first.w),
        lastWeek: toDate(last.w),
        recentWeeks: weeks.slice(-52).map((week) => week.c),
      };
    })
    .sort((a, b) => b.totalCommits - a.totalCommits);
}

interface ApiIssue {
  created_at: string;
  closed_at: string | null;
  pull_request?: { merged_at: string | null };
}

export async function fetchWorkItems(fullName: string, now: Date): Promise<WorkItemWindow> {
  const cutoff = new Date(now.getTime() - WINDOW_DAYS * DAY_MS).toISOString();
  const isOld = (issue: ApiIssue) => Date.parse(issue.created_at) < Date.parse(cutoff);
  const { rows, truncated } = await getPages<ApiIssue>(
    `/repos/${fullName}/issues?state=all&sort=created&direction=desc&per_page=100`,
    pageLimits().items,
    (page) => page.some(isOld),
  );
  const items = rows
    .filter((issue) => !isOld(issue))
    .map(
      (issue): WorkItem => ({
        kind: issue.pull_request ? "pull" : "issue",
        createdAt: issue.created_at,
        closedAt: issue.closed_at,
        mergedAt: issue.pull_request?.merged_at ?? null,
      }),
    );
  return { since: truncated ? (items.at(-1)?.createdAt ?? cutoff) : cutoff, truncated, items };
}

interface ApiRelease {
  name: string | null;
  tag_name: string;
  html_url: string;
  published_at: string | null;
  draft: boolean;
  prerelease: boolean;
  assets: { download_count: number }[];
}

export async function fetchReleases(fullName: string): Promise<ReleaseList> {
  const { rows, truncated } = await getPages<ApiRelease>(
    `/repos/${fullName}/releases?per_page=100`,
    pageLimits().releases,
  );
  const items = rows
    .flatMap((release): Release[] =>
      release.draft || !release.published_at
        ? []
        : [
            {
              name: release.name || release.tag_name,
              tag: release.tag_name,
              url: release.html_url,
              publishedAt: release.published_at,
              isPrerelease: release.prerelease,
              assetCount: release.assets.length,
              downloads: release.assets.reduce((sum, asset) => sum + asset.download_count, 0),
            },
          ],
    )
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return { truncated, items };
}

export async function fetchStarHistory(fullName: string): Promise<StarHistory> {
  const { rows, truncated } = await getPages<{ week: number; total: number }>(
    `/repos/${fullName}/stargazers/history?per_page=30`,
    pageLimits().stars,
  );
  return {
    complete: !truncated,
    weeks: rows.map(({ week, total }) => ({ week: toDate(week), count: total })).reverse(),
  };
}
