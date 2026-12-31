const NONE = "Not available";

const whole = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export const formatNumber = (value: number | null) => (value === null ? NONE : whole.format(value));

export const formatCompact = (value: number | null) =>
  value === null ? NONE : (Math.abs(value) < 10_000 ? whole : compact).format(value);

export const formatDate = (iso: string) => date.format(new Date(iso));

export const formatDateTime = (iso: string) => `${dateTime.format(new Date(iso))} UTC`;

export function formatHours(hours: number | null): string {
  if (hours === null) return NONE;
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} h`;
  return `${Math.round(hours / 2.4) / 10} days`;
}
