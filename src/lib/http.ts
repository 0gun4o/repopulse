import { findRepo } from "./db";
import { GitHubError, type GitHubErrorKind } from "./github";
import { PrivateRepoError } from "./sync";
import type { StoredRepo } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const GITHUB_STATUS: Record<GitHubErrorKind, number> = {
  not_found: 404,
  rate_limited: 429,
  bad_token: 502,
  forbidden: 502,
  pending: 503,
  unavailable: 502,
};

function errorResponse(error: unknown): Response {
  const body = (status: number, code: string, message: string, headers?: HeadersInit) =>
    Response.json({ error: { code, message } }, { status, headers });

  if (error instanceof ApiError) return body(error.status, error.code, error.message);
  if (error instanceof PrivateRepoError) return body(403, "private_repository", error.message);
  if (error instanceof GitHubError) {
    const wait = error.retryAt && Math.max(1, Math.ceil((error.retryAt.getTime() - Date.now()) / 1000));
    return body(GITHUB_STATUS[error.kind], `github_${error.kind}`, error.message, wait ? { "Retry-After": `${wait}` } : {});
  }
  console.error(error);
  return body(500, "internal", "Something went wrong. The server log has the details.");
}

/** Wraps a route handler so that every error becomes a JSON response. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Response | Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export interface RepoParams {
  params: Promise<{ owner: string; repo: string }>;
}

export async function requireRepo({ params }: RepoParams): Promise<StoredRepo> {
  const { owner, repo } = await params;
  const stored = findRepo(`${owner}/${repo}`);
  if (!stored) throw new ApiError(404, "not_tracked", `${owner}/${repo} is not tracked by RepoPulse.`);
  return stored;
}
