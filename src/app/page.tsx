import Link from "next/link";
import { AddRepoForm, RefreshAllButton } from "@/components/actions";
import { PulseStrip, Rating } from "@/components/ui";
import { listRepos } from "@/lib/db";
import { formatCompact, formatDate, formatDateTime } from "@/lib/format";
import { buildSummary } from "@/lib/report";

export const dynamic = "force-dynamic";

export default function OverviewPage() {
  const repos = listRepos().map(buildSummary);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold">Repositories</h1>
        <AddRepoForm />
      </div>

      {!process.env.GITHUB_TOKEN && (
        <p className="mt-6 rounded-md border border-line px-4 py-3 text-sm text-muted">
          No GitHub token is set, so GitHub allows about 60 requests per hour. That is enough to sync around four
          repositories. Set <code className="text-ink">GITHUB_TOKEN</code> on the server for more and for longer history.
        </p>
      )}

      {repos.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-line px-6 py-16 text-center">
          <p className="font-medium">No repositories yet</p>
          <p className="mt-1 text-sm text-muted">Add one above to fetch its data from GitHub.</p>
        </div>
      ) : (
        <>
          <ul className="mt-8 divide-y divide-line rounded-lg border border-line bg-surface">
            {repos.map(({ repo, health, openIssues, openPulls, latestRelease, commitActivity, syncedAt, warnings }) => (
              <li key={repo.id} className="relative grid gap-4 p-4 hover:bg-raised sm:p-5 lg:grid-cols-[minmax(0,1fr)_14rem_8rem]">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">
                    <Link href={`/r/${repo.fullName}`} className="after:absolute after:inset-0">
                      {repo.fullName}
                    </Link>
                  </h2>
                  {repo.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{repo.description}</p>}
                  <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    {[
                      ["Stars", formatCompact(repo.stars)],
                      ["Forks", formatCompact(repo.forks)],
                      ["Open issues", formatCompact(openIssues)],
                      ["Open PRs", formatCompact(openPulls)],
                      ["Latest release", latestRelease ? formatDate(latestRelease.publishedAt) : "None found"],
                    ].map(([label, value]) => (
                      <div key={label} className="flex gap-1.5">
                        <dt className="text-muted">{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <div>
                  <p className="mb-2 text-xs text-muted">Commits per week, last year</p>
                  {commitActivity?.length ? <PulseStrip weeks={commitActivity} /> : <p className="text-sm text-muted">Not available</p>}
                </div>
                <div className="lg:text-right">
                  <p className="text-xs text-muted">Health score</p>
                  <p className="text-2xl font-semibold">{health.score ?? "–"}</p>
                  <Rating rating={health.rating} />
                </div>
                <p className="text-xs text-muted lg:col-span-3">
                  Synced {formatDateTime(syncedAt)}
                  {warnings.length > 0 && ". Some data could not be updated, open the repository for details."}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <RefreshAllButton />
          </div>
        </>
      )}
    </>
  );
}
