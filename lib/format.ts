export function cents(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function money(n: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

export function processLabel(process: string | null | undefined): string {
  if (process === "fdm") return "FDM";
  if (process === "resin") return "Resin";
  if (process === "laser") return "Laser";
  return "Auto";
}

export function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

export function newEventId(): string {
  return `evt_${crypto.randomUUID()}`;
}

export type QuoteLine = { label: string; detail: string; amount: number };

export function asLines(value: unknown): QuoteLine[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (row): row is QuoteLine =>
      !!row &&
      typeof row === "object" &&
      typeof (row as QuoteLine).label === "string" &&
      typeof (row as QuoteLine).detail === "string" &&
      typeof (row as QuoteLine).amount === "number",
  );
}

export function asStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function asParams(value: unknown): Record<string, string | number | boolean | null> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, string | number | boolean | null>;
}
