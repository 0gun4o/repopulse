"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-semibold">This page could not be loaded</h1>
      <p className="mt-2 text-muted">The server log has the details.</p>
      <button type="button" onClick={reset} className="mt-6 rounded-md bg-ink px-4 py-2 text-sm font-medium text-page">
        Try again
      </button>
    </div>
  );
}
