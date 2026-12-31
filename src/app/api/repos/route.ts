import { listRepos } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { parseRepoName } from "@/lib/repo-name";
import { buildSummary } from "@/lib/report";
import { syncRepo } from "@/lib/sync";

export const dynamic = "force-dynamic";

export const GET = route(() => Response.json({ repos: listRepos().map(buildSummary) }));

export const POST = route(async (request: Request) => {
  const body: unknown = await request.json().catch(() => null);
  const input = body && typeof body === "object" && "repo" in body ? body.repo : null;
  const fullName = typeof input === "string" ? parseRepoName(input) : null;
  if (!fullName) throw new ApiError(400, "invalid_repository", 'Enter a repository as "owner/name" or a github.com address.');
  const { repo } = await syncRepo(fullName);
  return Response.json({ repo: repo.fullName }, { status: 201 });
});
