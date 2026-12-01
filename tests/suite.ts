import assert from "node:assert/strict";
import { prisma } from "../lib/db";
import { priceJob } from "../lib/pricing";
import { parsePrompt } from "../lib/design/parse";
import { buildSolid } from "../lib/design/build";
import { meshVolumeMm3 } from "../lib/design/mesh";
import { buildPlate } from "../lib/design/plate";
import { prepareRevision } from "../lib/jobs/interpret";
import { createDesignedJob, checkoutSession, markFailed, reviseDesignedJob } from "../lib/jobs/service";
import { finishJob, startJob } from "../lib/jobs/staff";
import { applyDesignCallback } from "../lib/webhooks/apply";
import { webhookAuthorized } from "../lib/auth";
import { buildJobCreated, buildSchedulePayload } from "../lib/webhooks/payloads";
import { runDesignJobs, runDesignTests } from "./designs";
import { runWorkflow2Tests } from "./workflow2";

async function main() {
await runDesignTests();

const pla = {
  id: "pla",
  name: "PLA",
  unit: "g",
  ratePerUnit: 0.025,
  machineRatePerHour: 10,
  handlingFee: 2,
  markup: 2,
  minimumOrder: 15,
  density: 1.24,
  assumption: null,
};

const priced = priceJob(pla, { quantity: 9.4, minutes: 47, quantityLabel: "9.4 g" });
assert.equal(priced.materialCost, 0.24);
assert.equal(priced.machineCost, 7.83);
assert.equal(priced.handlingCost, 2);
assert.equal(priced.cost, 10.07);
assert.equal(priced.quoteAmount, 20.14);
assert.equal(priced.minimumApplied, false);

const gopro = parsePrompt("GoPro mount for a 32mm bike handlebar", null);
assert.equal(gopro.templateId, "gopro_mount");
assert.equal(gopro.process, "fdm");
assert.equal(gopro.params.bar_diameter_mm, 32);
assert.match(gopro.processReason, /FDM/);

const plate = parsePrompt("walnut-look nameplate for Ross Fab Club", null);
assert.equal(plate.templateId, "nameplate");
assert.equal(plate.process, "laser");
assert.equal(plate.params.text, "Ross Fab Club");
assert.equal(plate.params.finish, "walnut");
assert.equal(plate.materialHint, "birch");

const mini = parsePrompt("28mm wizard miniature", null);
assert.equal(mini.templateId, "mini_figure");
assert.equal(mini.process, "resin");
assert.equal(mini.params.height_mm, 28);

const mesh = buildSolid("gopro_mount", gopro.params);
const grams = Math.round(((meshVolumeMm3(mesh) / 1000) * 1.24) * 10) / 10;
console.log("gopro grams", grams, "bbox volume mm3", meshVolumeMm3(mesh));
assert.equal(grams, 9.4);

const svg = buildPlate({
  width: 160,
  height: 46,
  text: "Ross Fab Club",
  shape: "rect",
  corner: 4,
  thickness: 3,
});
assert.match(svg.svg, /Ross Fab Club/);
assert.ok(svg.stl.length > 200);

assert.equal(webhookAuthorized("nope"), false);
assert.equal(webhookAuthorized("test-secret"), true);

const { PrismaClient } = await import("@prisma/client");
const seed = new PrismaClient();
await seed.material.createMany({
  data: [
    { id: "pla", process: "fdm", name: "PLA", unit: "g", ratePerUnit: 0.025, machineRatePerHour: 10, handlingFee: 2, markup: 2, minimumOrder: 15, density: 1.24, isDefault: true },
    { id: "resin-basic", process: "resin", name: "Standard resin", unit: "ml", ratePerUnit: 0.05, machineRatePerHour: 8, handlingFee: 4, markup: 2, minimumOrder: 20, density: 1.1, assumption: "Placeholder rate — confirm resin pricing before production.", isDefault: true },
    { id: "birch", process: "laser", name: "Birch plywood", unit: "cm2", ratePerUnit: 0.01, machineRatePerHour: 30, handlingFee: 2, markup: 2, minimumOrder: 12, assumption: "Placeholder sheet rate — walnut-look birch is stained, not a different price.", isDefault: true },
    { id: "acrylic", process: "laser", name: "Cast acrylic", unit: "cm2", ratePerUnit: 0.03, machineRatePerHour: 30, handlingFee: 2, markup: 2, minimumOrder: 12, assumption: "Placeholder sheet rate — confirm acrylic pricing before production.", isDefault: false },
  ],
});
await seed.machine.createMany({
  data: [
    { name: "Prusa MK4", type: "fdm", bedXmm: 250, bedYmm: 210, bedZmm: 220, status: "online" },
    { name: "Voron 2.4", type: "fdm", bedXmm: 350, bedYmm: 350, bedZmm: 340, status: "online" },
    { name: "Ender-3 V2", type: "fdm", bedXmm: 220, bedYmm: 220, bedZmm: 250, status: "offline" },
    { name: "Saturn", type: "resin", bedXmm: 218, bedYmm: 122, bedZmm: 220, status: "online" },
    { name: "xTool", type: "laser", bedXmm: 600, bedYmm: 305, bedZmm: 12, status: "online" },
  ],
});
await seed.$disconnect();

const created = await createDesignedJob({
  sessionId: "sess-test",
  prompt: "GoPro mount for a 32mm bike handlebar",
  processOverride: null,
});
assert.equal(created.status, "quoted");
assert.equal(created.process, "fdm");
assert.equal(created.parameters && (created.parameters as { bar_diameter_mm: number }).bar_diameter_mm, 32);
assert.ok(created.stlData && created.stlData.byteLength > 100);
assert.equal(created.massG, 9.4);
assert.equal(created.estimatedMinutes, 47);
assert.equal(created.quoteAmount, 20.14);
console.log("quote", created.quoteAmount, "mass", created.massG, "minutes", created.estimatedMinutes);

const createdPayload = await buildJobCreated(created.id, "evt_created_shape");
assert.equal(createdPayload.event, "job.created");
assert.equal(createdPayload.job.status, "designing");
assert.ok(createdPayload.materials.some((material) => material.id === "pla"));
assert.equal(createdPayload.callback.method, "PATCH");

const revised = await reviseDesignedJob({
  jobId: created.id,
  sessionId: "sess-test",
  message: "make it 40mm",
  processOverride: null,
});
assert.ok(revised);
assert.equal((revised!.parameters as { bar_diameter_mm: number }).bar_diameter_mm, 40);

const prep = prepareRevision(
  { prompt: "x", templateId: "gopro_mount", parameters: { bar_diameter_mm: 32 }, processOverride: null },
  "make it 40mm",
  null,
);
assert.equal(prep.parameters?.bar_diameter_mm, 40);

await prisma.job.update({ where: { id: created.id }, data: { inCart: true, status: "quoted" } });
const accepted = await checkoutSession("sess-test");
assert.equal(accepted.length, 1);
assert.equal(accepted[0].status, "queued");
assert.ok(accepted[0].machineId);

const acceptedPayload = await buildSchedulePayload(accepted[0].id, "evt_shape", "job.accepted");
assert.equal(acceptedPayload.event, "job.accepted");
assert.equal(acceptedPayload.failure, null);
assert.ok(acceptedPayload.machines.length >= 5);
assert.equal(acceptedPayload.job.bbox_mm.x > 0, true);

const replay = await applyDesignCallback(created.id, { event_id: created.designEventId! });
assert.equal(replay.idempotent, true);
assert.equal(replay.statusCode, 200);

const failed = await markFailed(accepted[0].id, "Layer shift, part lifted");
assert.equal(failed?.status, "queued");
assert.notEqual(failed?.machineId, null);
const failureEvent = await prisma.jobEvent.findFirst({ where: { jobId: accepted[0].id, type: "print_failed" } });
assert.equal(failureEvent?.reason, "Layer shift, part lifted");
const scheduleEvent = await prisma.jobEvent.findFirst({
  where: { jobId: accepted[0].id, type: "schedule_callback" },
  orderBy: { createdAt: "desc" },
});
assert.match(scheduleEvent?.reason ?? "", /Requeued|Earliest/);

const printing = await startJob(failed!.id);
assert.equal(printing?.status, "printing");
const started = await prisma.jobEvent.findFirst({ where: { jobId: failed!.id, type: "print_start" } });
assert.match(started?.reason ?? "", /Simulated/);

const done = await finishJob(failed!.id);
assert.equal(done?.status, "ready_for_pickup");
const notice = await prisma.notice.findFirst({ where: { jobId: failed!.id } });
assert.match(notice?.message ?? "", /ready for pickup/);

const nameplate = await createDesignedJob({
  sessionId: "sess-test",
  prompt: "walnut-look nameplate for Ross Fab Club",
  processOverride: null,
});
assert.equal(nameplate.process, "laser");
assert.match(nameplate.svgSource ?? "", /Ross Fab Club/);
assert.ok((nameplate.quoteAmount ?? 0) >= 12);

const unauthorized = await applyDesignCallback("missing", { event_id: "evt_nope" });
assert.equal(unauthorized.statusCode, 404);

await runDesignJobs();

await runWorkflow2Tests();

console.log("suite ok");
await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
