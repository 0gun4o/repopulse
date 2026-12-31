import { contributorStats, sum } from "./analytics";
import { formatDate } from "./format";
import type { CommunityFiles, RepoData, WorkItem } from "./types";

const DAY_MS = 86_400_000;
/** Newer items are ignored, because nobody had a fair chance to handle them yet. */
const GRACE_DAYS = 7;
const MIN_ITEMS = 5;
/** Below this many measurable points a total would say more about missing data than about the project. */
const MIN_MEASURABLE = 50;

export interface Criterion {
  id: string;
  label: string;
  maxPoints: number;
  /** Null when the criterion could not be measured. It is then left out of the total. */
  points: number | null;
  /** What was measured. */
  finding: string;
  /** How points are awarded. */
  rule: string;
}

export interface Health {
  /** 0 to 100, or null when too little could be measured. */
  score: number | null;
  rating: "Strong" | "Good" | "Fair" | "Needs attention" | "Not enough data";
  earned: number;
  measurable: number;
  criteria: Criterion[];
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const percent = (share: number) => `${Math.round(share * 100)}%`;

const FILES: { key: keyof CommunityFiles; label: string; points: number }[] = [
  { key: "readme", label: "README", points: 5 },
  { key: "license", label: "license", points: 5 },
  { key: "contributing", label: "contributing guide", points: 5 },
  { key: "codeOfConduct", label: "code of conduct", points: 4 },
  { key: "issueTemplate", label: "issue template", points: 3 },
  { key: "pullRequestTemplate", label: "pull request template", points: 3 },
];

/** Returns a share from 0 to 1 and a description, or a null share with the reason. */
type Measurement = [share: number | null, finding: string];

function community({ community: files }: RepoData): Measurement {
  if (!files) return [null, "Community files could not be read."];
  const missing = FILES.filter((file) => !files[file.key]);
  const earned = sum(FILES.filter((file) => files[file.key]).map((file) => file.points));
  return [
    earned / 25,
    missing.length ? `Missing: ${missing.map((file) => file.label).join(", ")}.` : "All six files found.",
  ];
}

function activity({ commitActivity }: RepoData, now: number): Measurement {
  if (!commitActivity) return [null, "Commit statistics are not available."];
  // The current week is still running, so it must not count against the project.
  const finished = commitActivity.filter((week) => now - Date.parse(week.week) >= 7 * DAY_MS);
  const active = finished.slice(-13).filter((week) => week.count > 0).length;
  return [active / 13, `Commits in ${active} of the last 13 full weeks.`];
}

function releases({ releases: list }: RepoData, now: number): Measurement {
  if (!list) return [null, "Releases could not be read."];
  const latest = list.items[0];
  if (!latest) return [0, "No published GitHub releases."];
  const days = Math.max(0, Math.floor((now - Date.parse(latest.publishedAt)) / DAY_MS));
  return [clamp((365 - days) / (365 - 90)), `Latest release on ${formatDate(latest.publishedAt)}, ${days} days before the sync.`];
}

function handled({ workItems }: RepoData, kind: WorkItem["kind"], target: number, now: number): Measurement {
  const noun = kind === "issue" ? "issues" : "pull requests";
  if (!workItems) return [null, `Recent ${noun} could not be read.`];
  const mature = workItems.items.filter(
    (item) => item.kind === kind && now - Date.parse(item.createdAt) >= GRACE_DAYS * DAY_MS,
  );
  if (mature.length < MIN_ITEMS) {
    return [null, `Only ${mature.length} ${noun} old enough to judge. At least ${MIN_ITEMS} are needed.`];
  }
  const closed = mature.filter((item) => item.closedAt).length;
  const share = closed / mature.length;
  return [clamp(share / target), `${closed} of ${mature.length} recent ${noun} handled (${percent(share)}).`];
}

function diversity({ contributors }: RepoData): Measurement {
  const share = contributors && contributorStats(contributors).topShare;
  if (share === null) return [null, "No contributor statistics for the last 52 weeks."];
  return [clamp((1 - share) / 0.5), `The busiest person made ${percent(share)} of commits in the last 52 weeks.`];
}

export function healthScore(data: RepoData, syncedAt: string): Health {
  const now = Date.parse(syncedAt);
  const define = (id: string, label: string, maxPoints: number, rule: string, [share, finding]: Measurement) => ({
    id,
    label,
    maxPoints,
    points: share === null ? null : Math.round(share * maxPoints * 10) / 10,
    finding,
    rule,
  });

  const criteria: Criterion[] = [
    define(
      "community",
      "Community files",
      25,
      `Points per file: ${FILES.map((file) => `${file.label} ${file.points}`).join(", ")}.`,
      community(data),
    ),
    define("activity", "Commit activity", 20, "Full points for commits in each of the last 13 full weeks, proportional below.", activity(data, now)),
    define("releases", "Release recency", 10, "Full points up to 90 days since the latest release, falling evenly to 0 at 365 days.", releases(data, now)),
    define("issues", "Issue handling", 15, "Share of recent issues that are closed. Full points at 60%. Issues from the last 7 days are ignored.", handled(data, "issue", 0.6, now)),
    define("pulls", "Pull request handling", 15, "Share of recent pull requests that are merged or closed. Full points at 80%. Pull requests from the last 7 days are ignored.", handled(data, "pull", 0.8, now)),
    define("diversity", "Contributor diversity", 15, "Full points when the busiest person made at most 50% of commits, falling evenly to 0 at 100%. Bots are ignored.", diversity(data)),
  ];

  const measured = criteria.filter((criterion) => criterion.points !== null);
  const earned = Math.round(sum(measured.map((criterion) => criterion.points!)) * 10) / 10;
  const measurable = sum(measured.map((criterion) => criterion.maxPoints));
  const score = measurable < MIN_MEASURABLE ? null : Math.round((earned / measurable) * 100);
  return { score, rating: rate(score), earned, measurable, criteria };
}

function rate(score: number | null): Health["rating"] {
  if (score === null) return "Not enough data";
  if (score >= 80) return "Strong";
  if (score >= 60) return "Good";
  if (score >= 40) return "Fair";
  return "Needs attention";
}
