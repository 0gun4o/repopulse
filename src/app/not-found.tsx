import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-semibold">Nothing here</h1>
      <p className="mt-2 text-muted">This page does not exist, or the repository is not tracked.</p>
      <Link href="/" className="mt-6 inline-block text-accent underline">
        Go to all repositories
      </Link>
    </div>
  );
}
