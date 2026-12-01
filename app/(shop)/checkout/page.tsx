"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useState } from "react";
import { Magnetic } from "@/components/space/ui";

export default function CheckoutPage() {
  const reduce = useReducedMotion();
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
      <p className="font-display text-[11px] uppercase tracking-[0.32em] text-amber">Mock checkout</p>
      <h1 className="mt-2 font-display text-3xl tracking-tight">Confirm the order</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        No payment is collected. Confirming accepts every quoted job in the cart and books the next open machine. This is a demo, not a charge.
      </p>
      {state === "done" ? (
        <motion.div className="hud mt-8 rounded-3xl bg-[#070814]/90 p-6" initial={reduce ? false : { y: 12 }} animate={{ y: 0 }}>
          <p className="text-lg font-medium">You&apos;re booked.</p>
          <p className="mt-2 text-sm text-muted">The jobs are on the shop queue. You can follow them from My jobs.</p>
          <Link href="/jobs" className="mt-4 inline-flex rounded-full bg-cyan px-4 py-2 text-sm font-medium text-[#06221c]">
            My jobs
          </Link>
        </motion.div>
      ) : (
        <Magnetic
          disabled={state === "working"}
          onClick={() => void confirm()}
          className="mt-8 rounded-full bg-white px-5 py-3 text-sm font-medium text-[#12141a] disabled:opacity-50"
        >
          {state === "working" ? "Booking…" : "Confirm order"}
        </Magnetic>
      )}
      {state === "empty" && <p className="mt-4 text-sm text-muted">The cart is empty.</p>}
      {state === "error" && <p className="mt-4 text-sm text-rose-300">{message}</p>}
    </main>
  );
}
