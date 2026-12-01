import Link from "next/link";
import { readSessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { money, processLabel } from "@/lib/format";
import { toPublicJob } from "@/lib/jobs/dto";
import { CartRow } from "@/components/cart-row";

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
      <h1 className="text-3xl font-semibold tracking-tight">Cart</h1>
      <p className="mt-2 text-sm text-muted">Checkout is a mock. Confirming accepts the jobs and books machine time. No card is charged.</p>
      {jobs.length === 0 ? (
        <div className="glass mt-8 rounded-3xl p-8 text-sm text-muted">
          Nothing here yet. <Link className="text-cyan" href="/">Describe a part</Link>.
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {jobs.map((job) => (
            <CartRow key={job.id} job={toPublicJob(job)} label={`${processLabel(job.process)} · ${money(job.quoteAmount ?? 0)}`} />
          ))}
          <div className="flex items-center justify-between pt-4">
            <span className="text-sm text-muted">Total</span>
            <span className="text-2xl font-semibold tabular-nums">{money(total)}</span>
          </div>
          <Link href="/checkout" className="mt-2 inline-flex rounded-full bg-cyan px-5 py-3 text-sm font-medium text-[#06221c]">
            Checkout
          </Link>
        </div>
      )}
    </main>
  );
}
