"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { SyncResult } from "@/lib/sync";

const BUTTON = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-raised disabled:opacity-60";

async function send<T>(method: "POST" | "DELETE", url: string, body?: object): Promise<T> {
  const response = await fetch(url, {
    method,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => {
    throw new Error("Could not reach the RepoPulse server.");
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error?.message ?? `The server returned HTTP ${response.status}.`);
  return result as T;
}

/** Runs one request at a time and keeps its error message. */
function useAction() {
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<void>) =>
    startTransition(async () => {
      setError(null);
      try {
        await action();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    });
  return { busy, error, run };
}

function ErrorText({ children }: { children: string | null }) {
  return (
    <p role="alert" className="mt-2 max-w-prose text-sm text-serious empty:hidden">
      {children}
    </p>
  );
}

export function AddRepoForm() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const { repo } = await send<{ repo: string }>("POST", "/api/repos", { repo: input });
          router.push(`/r/${repo}`);
        });
      }}
    >
      <label htmlFor="repo" className="text-sm text-muted">
        Track a repository
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id="repo"
          required
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="owner/name or GitHub URL"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="w-full min-w-0 rounded-md border border-line bg-surface px-3 py-2 placeholder:text-muted sm:w-80"
        />
        <button type="submit" disabled={busy} className="whitespace-nowrap rounded-md bg-ink px-4 py-2 text-sm font-medium text-page disabled:opacity-60">
          {busy ? "Fetching…" : "Add"}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

export function RefreshAllButton() {
  const router = useRouter();
  const { busy, error, run } = useAction();
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        className={BUTTON}
        onClick={() =>
          run(async () => {
            const { results } = await send<{ results: SyncResult[] }>("POST", "/api/sync");
            router.refresh();
            const failed = results.filter((result) => !result.ok);
            if (failed.length) throw new Error(failed.map((result) => `${result.repo}: ${result.error}`).join(" "));
          })
        }
      >
        {busy ? "Refreshing…" : "Refresh all"}
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function RepoActions({ fullName }: { fullName: string }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const api = `/api/repos/${fullName}`;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          className={BUTTON}
          onClick={() =>
            run(async () => {
              const { repo } = await send<{ repo: string }>("POST", `${api}/sync`);
              // The name changes when the repository was renamed on GitHub.
              if (repo === fullName) router.refresh();
              else router.replace(`/r/${repo}`);
            })
          }
        >
          {busy ? "Working…" : "Refresh"}
        </button>
        {(["JSON", "CSV", "Markdown"] as const).map((label) => (
          <a key={label} href={`${api}/export?format=${label === "Markdown" ? "md" : label.toLowerCase()}`} download className={BUTTON}>
            Export {label}
          </a>
        ))}
        <button
          type="button"
          disabled={busy}
          className={`${BUTTON} text-serious`}
          onClick={() => {
            const question = `Remove ${fullName} from RepoPulse?\n\nIts recorded daily history will be deleted and cannot be fetched again. The repository on GitHub is not affected.`;
            if (!window.confirm(question)) return;
            run(async () => {
              await send("DELETE", api);
              router.push("/");
              router.refresh();
            });
          }}
        >
          Remove
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
