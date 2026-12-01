import Link from "next/link";
import { readSessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { money, processLabel } from "@/lib/format";
import { toPublicJob } from "@/lib/jobs/dto";
import { CartRow } from "@/components/cart-row";
import { Reveal } from "@/components/space/ui";

export default async function CartPage() {
  const session = await readSessionId();
  const jobs = session
    ? await prisma.job.findMany({
        where: { sessionId: session, inCart: true, status: "quoted" },
        include: { machine: true, material: true },
        orderBy: { updatedAt: "desc" },
      })
    : [];
  const total = jobs.reduce((sum, job) => sum + (job.quoteAmount ?? 0), 0);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl tracking-tight">Cart</h1>
      <p className="mt-2 text-sm text-muted">Checkout is a mock. Confirming accepts the jobs and books machine time. No card is charged.</p>
      {jobs.length === 0 ? (
        <div className="hud mt-8 rounded-3xl bg-[#070814]/80 p-8 text-sm text-muted">
          Nothing here yet. <Link className="text-cyan" href="/">Describe a part</Link>.
        </div>
      ) : (
        <Reveal className="mt-6 space-y-3">
          {jobs.map((job) => (
            <CartRow key={job.id} job={toPublicJob(job)} label={`${processLabel(job.process)} · ${money(job.quoteAmount ?? 0)}`} />
          ))}
          <div className="flex items-center justify-between pt-4">
            <span className="text-sm text-muted">Total</span>
            <span className="font-display text-2xl tabular-nums">{money(total)}</span>
          </div>
          <Link href="/checkout" className="mt-2 inline-flex rounded-full bg-cyan px-5 py-3 text-sm font-medium text-[#06221c] shadow-[0_0_24px_rgba(94,234,212,0.35)]">
            Checkout
          </Link>
        </Reveal>
      )}
    </main>
  );
}
