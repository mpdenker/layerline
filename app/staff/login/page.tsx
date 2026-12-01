"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function StaffLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4">
      <p className="text-xs uppercase tracking-[0.22em] text-cyan">Staff</p>
      <h1 className="mt-2 text-3xl font-semibold">Shop floor</h1>
      <form
        className="glass mt-6 space-y-3 rounded-3xl p-5"
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          const response = await fetch("/api/staff/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ password }),
          });
          if (!response.ok) {
            setError("That password doesn't match.");
            return;
          }
          router.push("/staff");
          router.refresh();
        }}
      >
        <label className="block text-sm text-muted" htmlFor="password">
          Shared password
        </label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="min-h-11 w-full rounded-2xl border border-white/10 bg-black/30 px-3 text-base text-ink outline-none focus:border-cyan/50"
        />
        <button type="submit" className="w-full rounded-full bg-white py-3 text-sm font-medium text-[#12141a]">
          Enter
        </button>
        {error && <p className="text-sm text-rose-300">{error}</p>}
      </form>
    </main>
  );
}
