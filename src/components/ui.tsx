import { formatNumber } from "@/lib/format";
import type { Health } from "@/lib/health";
import type { WeekCount } from "@/lib/types";

const RATING: Record<Health["rating"], { icon: string; color: string }> = {
  Strong: { icon: "●", color: "text-good" },
  Good: { icon: "◕", color: "text-good" },
  Fair: { icon: "◑", color: "text-warning" },
  "Needs attention": { icon: "◔", color: "text-serious" },
  "Not enough data": { icon: "○", color: "text-muted" },
};

export function Rating({ rating }: { rating: Health["rating"] }) {
  return (
    <span className="whitespace-nowrap text-sm">
      <span className={RATING[rating].color} aria-hidden="true">
        {RATING[rating].icon}
      </span>{" "}
      {rating}
    </span>
  );
}

export function Panel({ id, title, note, children }: { id?: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 className="font-semibold">{title}</h2>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={value === formatNumber(null) ? "mt-1 text-muted" : "mt-1 text-2xl font-semibold"}>{value}</dd>
      {detail && <dd className="mt-0.5 text-xs text-muted">{detail}</dd>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>;
}

/** A year of weekly commits as a thin strip. */
export function PulseStrip({ weeks }: { weeks: WeekCount[] }) {
  const max = Math.max(1, ...weeks.map((week) => week.count));
  const total = weeks.reduce((sum, week) => sum + week.count, 0);
  return (
    <svg
      viewBox={`0 0 ${weeks.length * 4} 32`}
      preserveAspectRatio="none"
      className="h-8 w-full"
      role="img"
      aria-label={`${formatNumber(total)} commits in the last ${weeks.length} weeks`}
    >
      {weeks.map(({ week, count }, index) => {
        const height = count === 0 ? 1 : Math.max(2, (count / max) * 32);
        return (
          <rect key={week} x={index * 4} y={32 - height} width="3" height={height} fill={count ? "var(--color-series-1)" : "var(--color-line)"} />
        );
      })}
    </svg>
  );
}
