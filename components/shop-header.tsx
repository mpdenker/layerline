import Link from "next/link";
import { prisma } from "@/lib/db";
import { readSessionId } from "@/lib/auth";

export async function ShopHeader() {
  const session = await readSessionId();
  const cart = session ? await prisma.job.count({ where: { sessionId: session, inCart: true, status: "quoted" } }) : 0;
  const notices = session ? await prisma.notice.count({ where: { sessionId: session, read: false } }) : 0;
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07080d]/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="group flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-full border border-cyan/40 bg-cyan/10 font-display text-xs text-cyan shadow-[0_0_24px_rgba(94,234,212,0.35)]">
            L
          </span>
          <span>
            <span className="block font-display text-sm tracking-[0.28em]">LAYERLINE</span>
            <span className="block text-[11px] text-muted">Describe it. We make it.</span>
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-sm sm:gap-2">
          <Link href="/jobs" className="relative rounded-full px-3 py-2 text-muted hover:bg-white/5 hover:text-ink">
            Jobs
            {notices > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-cyan" />}
          </Link>
          <Link id="cart-anchor" href="/cart" className="rounded-full px-3 py-2 text-muted hover:bg-white/5 hover:text-ink">
            Cart{cart > 0 ? <span className="ml-1 text-cyan">{cart}</span> : null}
          </Link>
          <Link href="/staff" className="rounded-full px-3 py-2 text-muted hover:bg-white/5 hover:text-ink">
            Staff
          </Link>
        </nav>
      </div>
      <div className="laser-rule" />
    </header>
  );
}
