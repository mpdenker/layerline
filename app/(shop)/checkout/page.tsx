"use client";

import Link from "next/link";
import { useState } from "react";

export default function CheckoutPage() {
  const [state, setState] = useState<"ready" | "working" | "done" | "empty" | "error">("ready");
  const [message, setMessage] = useState<string | null>(null);

  async function confirm() {
    setState("working");
    const response = await fetch("/api/checkout", { method: "POST" });
    const data = await response.json();
    if (response.status === 409) {
      setState("empty");
      return;
    }
    if (!response.ok) {
      setState("error");
      setMessage(data.error ?? "Checkout failed.");
      return;
    }
    setState("done");
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <p className="text-xs uppercase tracking-[0.22em] text-amber">Mock checkout</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Confirm the order</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        No payment is collected. Confirming accepts every quoted job in the cart and books the next open machine. This is a demo, not a charge.
      </p>
      {state === "done" ? (
        <div className="glass mt-8 rounded-3xl p-6">
          <p className="text-lg font-medium">You&apos;re booked.</p>
          <p className="mt-2 text-sm text-muted">The jobs are on the shop queue. You can follow them from My jobs.</p>
          <Link href="/jobs" className="mt-4 inline-flex rounded-full bg-cyan px-4 py-2 text-sm font-medium text-[#06221c]">
            My jobs
          </Link>
        </div>
      ) : (
        <button
          type="button"
          disabled={state === "working"}
          onClick={() => void confirm()}
          className="mt-8 rounded-full bg-white px-5 py-3 text-sm font-medium text-[#12141a] disabled:opacity-50"
        >
          {state === "working" ? "Booking…" : "Confirm order"}
        </button>
      )}
      {state === "empty" && <p className="mt-4 text-sm text-muted">The cart is empty.</p>}
      {state === "error" && <p className="mt-4 text-sm text-rose-300">{message}</p>}
    </main>
  );
}
