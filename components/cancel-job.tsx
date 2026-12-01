"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const CANCELLABLE = new Set(["received", "designing", "quoted", "accepted", "queued"]);

export function CancelJob({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  if (!CANCELLABLE.has(status)) return null;
  return (
    <span>
      <button
        type="button"
        className="text-muted hover:text-ink"
        onClick={async () => {
          const response = await fetch(`/api/jobs/${id}/cancel`, { method: "POST" });
          if (!response.ok) {
            setError("This job can no longer be cancelled.");
            return;
          }
          router.refresh();
        }}
      >
        Cancel
      </button>
      {error && <span className="ml-2 text-rose-300">{error}</span>}
    </span>
  );
}
