"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { money, processLabel } from "@/lib/format";

export const CART_EVENT = "ll-cart-fly";

let drawerRequested = false;

type CartJob = { id: string; prompt: string; process: string | null; quote_amount: number | null; in_cart: boolean; status: string };

export function signalCartFly(from: DOMRect) {
  drawerRequested = true;
  window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { x: from.left + from.width / 2, y: from.top + from.height / 2 } }));
}

export function CartDrawer() {
  const reduce = useReducedMotion();
  const router = useRouter();
  const [open, setOpen] = useState(drawerRequested);
  const [jobs, setJobs] = useState<CartJob[]>([]);
  const [fly, setFly] = useState<{ x: number; y: number; tx: number; ty: number } | null>(null);

  useEffect(() => {
    if (open) void load();
  }, [open]);

  function close() {
    drawerRequested = false;
    setOpen(false);
  }

  useEffect(() => {
    const onFly = (event: Event) => {
      const detail = (event as CustomEvent<{ x: number; y: number }>).detail;
      const anchor = document.getElementById("cart-anchor")?.getBoundingClientRect();
      const tx = anchor ? anchor.left + anchor.width / 2 : window.innerWidth - 48;
      const ty = anchor ? anchor.top + anchor.height / 2 : 24;
      setFly({ x: detail.x, y: detail.y, tx, ty });
      setOpen(true);
      window.setTimeout(() => setFly(null), reduce ? 0 : 700);
    };
    window.addEventListener(CART_EVENT, onFly);
    return () => window.removeEventListener(CART_EVENT, onFly);
  }, [reduce]);

  async function load() {
    const response = await fetch("/api/jobs");
    if (!response.ok) return;
    const data = (await response.json()) as { jobs: CartJob[] };
    setJobs(data.jobs.filter((job) => job.in_cart && job.status === "quoted"));
  }

  const total = jobs.reduce((sum, job) => sum + (job.quote_amount ?? 0), 0);

  return (
    <>
      <AnimatePresence>
        {fly && !reduce && (
          <motion.span
            key="fly"
            initial={{ x: fly.x, y: fly.y, scale: 1, opacity: 1 }}
            animate={{ x: fly.tx, y: fly.ty, scale: 0.35, opacity: 0.2 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none fixed left-0 top-0 z-[80] h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan shadow-[0_0_18px_#5eead4]"
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {open && (
          <>
            <motion.button
              type="button"
              aria-label="Close cart"
              className="fixed inset-0 z-40 bg-black/50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={close}
            />
            <motion.aside
              role="dialog"
              aria-label="Cart"
              className="hud hud-corners z-[60] flex w-full max-w-md flex-col bg-[#070814] p-5 shadow-[-24px_0_80px_rgba(0,0,0,0.45)]"
              style={{ position: "fixed", top: 0, right: 0, bottom: 0, height: "100dvh" }}
              initial={reduce ? false : { x: 360 }}
              animate={{ x: 0 }}
              exit={reduce ? undefined : { x: 360 }}
              transition={{ type: "spring", stiffness: 280, damping: 30 }}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg tracking-[0.18em]">CART</h2>
                <button type="button" className="text-sm text-muted" onClick={close}>
                  Close
                </button>
              </div>
              <ul className="mt-5 flex-1 space-y-3 overflow-auto">
                {jobs.length === 0 && <li className="text-sm text-muted">Nothing in orbit yet.</li>}
                {jobs.map((job) => (
                  <li key={job.id} className="rounded-2xl border border-white/10 px-3 py-3">
                    <p className="text-sm">{job.prompt.split("\n")[0]}</p>
                    <p className="mt-1 text-xs text-muted">
                      {processLabel(job.process)} · {job.quote_amount != null ? money(job.quote_amount) : "—"}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-4 font-display text-2xl">{money(total)}</p>
              <div className="mt-4 flex gap-2">
                <Link href="/cart" className="flex-1 rounded-full border border-white/15 py-3 text-center text-sm" onClick={close}>
                  Open cart
                </Link>
                <button
                  type="button"
                  className="flex-1 rounded-full bg-cyan py-3 text-sm font-medium text-[#06221c]"
                  onClick={() => {
                    close();
                    router.push("/checkout");
                  }}
                >
                  Checkout
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
