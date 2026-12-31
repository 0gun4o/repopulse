import { vi } from "vitest";
import type { Contributor, RepoData, WorkItem } from "@/lib/types";

// Everything in this folder is invented test input. None of it is shipped with the application.

export const NOW = "2026-06-30T12:00:00.000Z";

export const daysAgo = (days: number) => new Date(Date.parse(NOW) - days * 86_400_000).toISOString();

export const item = (kind: WorkItem["kind"], opened: number, closed?: number, merged = false): WorkItem => ({
  kind,
  createdAt: daysAgo(opened),
  closedAt: closed === undefined ? null : daysAgo(closed),
  mergedAt: merged && closed !== undefined ? daysAgo(closed) : null,
});

export const contributor = (login: string, recentWeeks: number[], extra: Partial<Contributor> = {}): Contributor => ({
  login,
  url: `https://github.com/${login}`,
  avatarUrl: "",
  isBot: false,
  totalCommits: recentWeeks.reduce((a, b) => a + b, 0),
  firstWeek: "2025-07-06",
  lastWeek: "2026-06-28",
  recentWeeks,
  ...extra,
});

export const weeks = (counts: number[]) =>
  counts.map((count, index) => ({ week: daysAgo((counts.length - index) * 7).slice(0, 10), count }));

export function repoData(overrides: Partial<RepoData> = {}): RepoData {
  return {
    repo: {
      id: 1,
      fullName: "acme/widget",
      description: "A widget",
      url: "https://github.com/acme/widget",
      homepage: null,
      language: "TypeScript",
      topics: [],
      isPrivate: false,
      isArchived: false,
      isFork: false,
      createdAt: "2020-01-01T00:00:00Z",
      pushedAt: NOW,
      stars: 100,
      forks: 10,
      watchers: 5,
      openIssuesAndPulls: 12,
    },
    openPulls: 4,
    community: null,
    commitActivity: null,
    contributors: null,
    workItems: null,
    releases: null,
    starHistory: null,
    warnings: [],
    ...overrides,
  };
}

export const apiRepo = {
  id: 1,
  full_name: "acme/widget",
  description: "A widget",
  html_url: "https://github.com/acme/widget",
  homepage: "",
  language: "TypeScript",
  topics: [],
  private: false,
  archived: false,
  fork: false,
  created_at: "2020-01-01T00:00:00Z",
  pushed_at: NOW,
  stargazers_count: 100,
  forks_count: 10,
  subscribers_count: 5,
  open_issues_count: 12,
};

export type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };

/** Replaces fetch with a function from path to reply. Unknown paths answer 404. */
export function mockGitHub(reply: (path: string) => Reply | undefined) {
  const fetch = vi.fn(async (input: URL | string, init?: RequestInit) => {
    void init;
    const url = new URL(input);
    const { status = 200, body = null, headers } = reply(url.pathname + url.search) ?? { status: 404 };
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

/** A small, healthy repository. */
export const happyPath = (path: string): Reply | undefined => {
  if (path === "/repos/acme/widget") return { body: apiRepo };
  if (path.includes("/community/profile")) return { body: { files: { readme: {}, license: {}, issue_template: {} } } };
  if (path.includes("/pulls?")) return { body: [{}] };
  if (path.includes("/stats/commit_activity")) return { body: [{ week: 1782000000, total: 3 }] };
  if (path.includes("/stats/contributors")) return { body: [] };
  if (path.includes("/issues?")) return { body: [] };
  if (path.includes("/releases?")) return { body: [] };
  if (path.includes("/stargazers/history")) return { body: [{ week: 1782000000, total: 7 }] };
};

/** Gives a test its own empty in-memory database. */
export function freshDatabase() {
  vi.stubEnv("DATABASE_PATH", ":memory:");
  delete (globalThis as { repopulseDb?: unknown }).repopulseDb;
}
