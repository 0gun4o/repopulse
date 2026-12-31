export interface RepoInfo {
  id: number;
  fullName: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  isPrivate: boolean;
  isArchived: boolean;
  isFork: boolean;
  createdAt: string;
  pushedAt: string | null;
  stars: number;
  forks: number;
  watchers: number;
  /** GitHub's own count, which includes open pull requests. */
  openIssuesAndPulls: number;
}

export interface CommunityFiles {
  readme: boolean;
  license: boolean;
  contributing: boolean;
  codeOfConduct: boolean;
  issueTemplate: boolean;
  pullRequestTemplate: boolean;
}

/** `week` is the UTC date (YYYY-MM-DD) on which the week starts. */
export interface WeekCount {
  week: string;
  count: number;
}

export interface Contributor {
  login: string;
  url: string;
  avatarUrl: string;
  isBot: boolean;
  totalCommits: number;
  firstWeek: string;
  lastWeek: string;
  /** Commits per week for the last 52 weeks, oldest first. */
  recentWeeks: number[];
}

export interface WorkItem {
  kind: "issue" | "pull";
  createdAt: string;
  closedAt: string | null;
  mergedAt: string | null;
}

/** Issues and pull requests created since `since`, newest first. */
export interface WorkItemWindow {
  since: string;
  /** True when the request limit was reached before the full window was read. */
  truncated: boolean;
  items: WorkItem[];
}

export interface Release {
  name: string;
  tag: string;
  url: string;
  publishedAt: string;
  isPrerelease: boolean;
  assetCount: number;
  downloads: number;
}

export interface ReleaseList {
  truncated: boolean;
  items: Release[];
}

export interface StarHistory {
  /** False when only the most recent weeks were fetched. */
  complete: boolean;
  /** Stars gained per week, oldest first. */
  weeks: WeekCount[];
}

export interface Sections {
  openPulls: number | null;
  community: CommunityFiles | null;
  commitActivity: WeekCount[] | null;
  contributors: Contributor[] | null;
  workItems: WorkItemWindow | null;
  releases: ReleaseList | null;
  starHistory: StarHistory | null;
}

export type SectionName = keyof Sections;

export interface RepoData extends Sections {
  repo: RepoInfo;
  warnings: { section: SectionName; message: string }[];
}

export interface Snapshot {
  date: string;
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number | null;
  openPulls: number | null;
  downloads: number | null;
}

export interface StoredRepo {
  data: RepoData;
  syncedAt: string;
}
