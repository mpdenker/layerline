import { money } from "@/lib/format";
import type { PublicJob } from "@/lib/jobs/dto";

export function QuoteBreakdown({ job }: { job: PublicJob }) {
  if (!job.quote_lines.length) return null;
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-white/10">
        {job.quote_lines.map((line) => (
          <li key={line.label} className="flex items-start justify-between gap-4 py-2.5">
            <span>
              <span className="block text-sm text-ink">{line.label}</span>
              <span className="block text-xs text-muted">{line.detail}</span>
            </span>
            <span className="text-sm tabular-nums text-ink">{money(line.amount)}</span>
          </li>
        ))}
      </ul>
      {job.assumptions.length > 0 && (
        <ul className="space-y-2">
          {job.assumptions.map((item) => (
            <li key={item} className="flex gap-2 text-xs leading-relaxed text-muted">
              <span className="mt-0.5 shrink-0 rounded-full border border-amber/30 bg-amber/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-amber">
                Assumption
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
