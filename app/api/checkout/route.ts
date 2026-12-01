import { sessionId } from "@/lib/auth";
import { api } from "@/lib/http";
import { toPublicJob } from "@/lib/jobs/dto";
import { checkoutSession } from "@/lib/jobs/service";

export async function POST() {
  const session = await sessionId();
  const jobs = await checkoutSession(session);
  if (!jobs.length) return api({ ok: false, error: "cart_empty" }, 409);
  return api({ ok: true, mock_payment: true, jobs: jobs.map(toPublicJob) });
}
