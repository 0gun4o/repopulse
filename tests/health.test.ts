import { describe, expect, it } from "vitest";
import { healthScore } from "@/lib/health";
import type { RepoData } from "@/lib/types";
import { contributor, daysAgo, item, NOW, repoData, weeks } from "./helpers";

const release = (days: number) => ({
  name: "v1",
  tag: "v1",
  url: "",
  publishedAt: daysAgo(days),
  isPrerelease: false,
  assetCount: 0,
  downloads: 0,
});

const perfect = (): Partial<RepoData> => ({
  community: {
    readme: true,
    license: true,
    contributing: true,
    codeOfConduct: true,
    issueTemplate: true,
    pullRequestTemplate: true,
  },
  commitActivity: weeks(Array(52).fill(1)),
  releases: { truncated: false, items: [release(10)] },
  workItems: {
    since: daysAgo(91),
    truncated: false,
    items: [...Array(5).fill(item("issue", 20, 10)), ...Array(5).fill(item("pull", 20, 10, true))],
  },
  contributors: [contributor("ana", Array(52).fill(1)), contributor("ben", Array(52).fill(1))],
});

const points = (overrides: Partial<RepoData>, id: string) =>
  healthScore(repoData(overrides), NOW).criteria.find((criterion) => criterion.id === id)!.points;

describe("healthScore", () => {
  it("has criteria worth 100 points in total", () => {
    const { criteria } = healthScore(repoData(), NOW);
    expect(criteria.reduce((total, criterion) => total + criterion.maxPoints, 0)).toBe(100);
  });

  it("gives a flawless repository 100", () => {
    const health = healthScore(repoData(perfect()), NOW);
    expect(health).toMatchObject({ score: 100, earned: 100, measurable: 100, rating: "Strong" });
  });

  it("gives no score when too little was measured", () => {
    expect(healthScore(repoData(), NOW)).toMatchObject({ score: null, measurable: 0, rating: "Not enough data" });
  });

  it("leaves unmeasured criteria out instead of counting them as zero", () => {
    const { score, measurable } = healthScore(repoData({ ...perfect(), workItems: null }), NOW);
    expect({ score, measurable }).toEqual({ score: 100, measurable: 70 });
  });

  it("does not count the running week against a project", () => {
    const commitActivity = [...weeks(Array(13).fill(1)), { week: daysAgo(2).slice(0, 10), count: 0 }];
    expect(points({ commitActivity }, "activity")).toBe(20);
  });

  it("lowers release points evenly between 90 and 365 days", () => {
    const at = (days: number) => points({ releases: { truncated: false, items: [release(days)] } }, "releases");
    expect([at(90), at(200), at(365), at(900)]).toEqual([10, 6, 0, 0]);
    expect(points({ releases: { truncated: false, items: [] } }, "releases")).toBe(0);
  });

  it("ignores new items and needs at least five", () => {
    const window = (items: ReturnType<typeof item>[]) => ({
      workItems: { since: daysAgo(91), truncated: false, items },
    });
    const four = Array(4).fill(item("issue", 20, 10));
    expect(points(window([...four, item("issue", 2)]), "issues")).toBeNull();
    expect(points(window([...four, item("issue", 20)]), "issues")).toBe(15);
    expect(points(window(Array(5).fill(item("issue", 20))), "issues")).toBe(0);
  });

  it("gives a single maintainer no diversity points", () => {
    expect(points({ contributors: [contributor("ana", [1])] }, "diversity")).toBe(0);
  });
});
