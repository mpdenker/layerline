"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PublicJob } from "@/lib/jobs/dto";

export function CartRow({ job, label }: { job: PublicJob; label: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <article className="hud flex flex-col gap-3 rounded-3xl bg-[#070814]/80 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm text-ink">{job.prompt.split("\n")[0]}</p>
        <p className="text-xs text-muted">{label}</p>
      </div>
      <div className="flex gap-3 text-sm">
        <Link href={`/design/${job.id}`} className="text-cyan">
          View
        </Link>
        <button
          type="button"
          disabled={pending}
          className="text-muted hover:text-ink"
          onClick={async () => {
            setPending(true);
            await fetch(`/api/jobs/${job.id}/cart`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ in_cart: false }),
            });
            router.refresh();
          }}
        >
          Remove
        </button>
      </div>
    </article>
  );
}
