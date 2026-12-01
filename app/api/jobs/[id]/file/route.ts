import { isStaff, sessionId } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = await prisma.job.findUnique({ where: { id } });
  if (!job) return new Response("Not found", { status: 404 });
  const session = await sessionId();
  if (job.sessionId !== session && !(await isStaff())) return new Response("Not found", { status: 404 });

  const kind = new URL(request.url).searchParams.get("kind");
  const wantSvg = kind === "svg" || (!kind && !job.stlData && job.svgSource);
  if (wantSvg) {
    if (!job.svgSource) return new Response("No SVG", { status: 404 });
    return new Response(job.svgSource, {
      headers: {
        "content-type": "image/svg+xml",
        "content-disposition": `attachment; filename="layerline-${id}.svg"`,
      },
    });
  }
  if (!job.stlData) return new Response("No STL", { status: 404 });
  const bytes = job.stlData instanceof Uint8Array ? job.stlData : Buffer.from(job.stlData);
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "model/stl",
      "content-disposition": `attachment; filename="layerline-${id}.stl"`,
    },
  });
}
