import { notFound } from "next/navigation";
import { DesignStudio } from "@/components/design-studio";
import { isStaff, readSessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { toPublicJob } from "@/lib/jobs/dto";

export default async function DesignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await readSessionId();
  const job = await prisma.job.findUnique({ where: { id }, include: { machine: true, material: true } });
  if (!job) notFound();
  if (job.sessionId !== session && !(await isStaff())) notFound();
  return <DesignStudio job={toPublicJob(job)} />;
}
