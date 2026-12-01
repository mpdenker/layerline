"use client";

import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="text-sm text-muted hover:text-ink"
      onClick={async () => {
        await fetch("/api/staff/logout", { method: "POST" });
        router.push("/staff/login");
        router.refresh();
      }}
    >
      Log out
    </button>
  );
}
