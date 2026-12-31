import { describe, expect, it } from "vitest";
import { contributorStats, cumulativeStars, median, openIssues, totalDownloads, workItemStats } from "@/lib/analytics";
import { contributor, daysAgo, item, NOW, repoData } from "./helpers";

describe("basic figures", () => {
  it("computes medians", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it("subtracts pull requests from GitHub's issue count", () => {
    expect(openIssues(repoData())).toBe(8);
    expect(openIssues(repoData({ openPulls: null }))).toBeNull();
  });

  it("reports downloads only when a release has files", () => {
    const release = { name: "1", tag: "1", url: "", publishedAt: NOW, isPrerelease: false, assetCount: 0, downloads: 0 };
    expect(totalDownloads(repoData())).toBeNull();
    expect(totalDownloads(repoData({ releases: { truncated: false, items: [release] } }))).toBeNull();
    const items = [release, { ...release, assetCount: 2, downloads: 30 }];
    expect(totalDownloads(repoData({ releases: { truncated: false, items } }))).toBe(30);
  });
});

describe("workItemStats", () => {
  it("separates merged, closed and open pull requests", () => {
    const items = [item("pull", 1), item("pull", 3, 2, true), item("pull", 10, 7), item("issue", 2)];
    const stats = workItemStats({ since: daysAgo(91), truncated: false, items }, "pull", NOW);
    expect(stats).toMatchObject({
      opened: 3,
      merged: 1,
      closedUnmerged: 1,
      open: 1,
      medianHoursToMerge: 24,
      medianHoursToClose: 48,
    });
    expect(stats.weeks).toHaveLength(13);
    expect(stats.weeks.at(-1)).toMatchObject({ merged: 1, closedUnmerged: 0, open: 1 });
    expect(stats.weeks.at(-2)).toMatchObject({ merged: 0, closedUnmerged: 1, open: 0 });
  });

  it("leaves out weeks a truncated window does not fully cover", () => {
    const stats = workItemStats({ since: daysAgo(10), truncated: true, items: [item("issue", 10)] }, "issue", NOW);
    expect(stats.opened).toBe(1);
    expect(stats.weeks).toHaveLength(1);
  });
});

describe("contributorStats", () => {
  const recent = (commits: number) => [...Array(41).fill(0), commits, ...Array(10).fill(0)];

  it("ignores bots and finds newcomers", () => {
    const stats = contributorStats([
      contributor("ana", recent(6), { totalCommits: 50 }),
      contributor("ben", recent(2)),
      contributor("robot", recent(100), { isBot: true }),
    ]);
    expect(stats).toMatchObject({ active: 2, newcomers: 1, topShare: 0.75 });
    expect(stats.activePerWeek[41]).toBe(2);
  });

  it("handles repositories without contributors", () => {
    expect(contributorStats([])).toEqual({ active: 0, newcomers: 0, topShare: null, activePerWeek: [] });
  });
});

it("counts star totals back from the current total", () => {
  const weeks = [
    { week: "2026-06-14", count: 5 },
    { week: "2026-06-21", count: 3 },
  ];
  expect(cumulativeStars({ complete: false, weeks }, 100)).toEqual([
    { date: "2026-06-14", value: 97 },
    { date: "2026-06-21", value: 100 },
  ]);
});
