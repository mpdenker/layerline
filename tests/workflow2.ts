import assert from "node:assert/strict";
import { prisma } from "../lib/db";
import { webhookAuthorized } from "../lib/auth";
import { bedFits } from "../lib/design/pipeline";
import { startJob } from "../lib/jobs/staff";
import { markFailed } from "../lib/jobs/service";
import { startPrinter } from "../lib/printer/bridge";
import { machineCatalog, planSchedule } from "../lib/scheduling/schedule";
import { seedDemo } from "../prisma/seed";
import { applyScheduleCallback } from "../lib/webhooks/apply";
import { dispatchJobAccepted } from "../lib/webhooks/dispatch";
import { signWebhookBody, signedWebhookRequest } from "../lib/webhooks/sign";
import { GET as listMachines } from "../app/api/machines/route";
import { PATCH as schedulePatch } from "../app/api/jobs/[id]/schedule/route";

type MachineRow = { id: string; name: string; status: string };

async function withMachineStatus(apply: () => Promise<void>, fn: () => Promise<void>) {
  const saved = await prisma.machine.findMany({ select: { id: true, status: true } });
  try {
    await apply();
    await fn();
  } finally {
    for (const row of saved) {
      await prisma.machine.update({ where: { id: row.id }, data: { status: row.status } });
    }
  }
}

async function machineByName(name: string): Promise<MachineRow> {
  const machine = await prisma.machine.findFirstOrThrow({ where: { name } });
  return machine;
}

async function acceptedJob(input: {
  sessionId: string;
  process?: string;
  bbox: { x: number; y: number; z: number };
  minutes?: number;
}) {
  return prisma.job.create({
    data: {
      sessionId: input.sessionId,
      prompt: `schedule ${input.sessionId}`,
      status: "accepted",
      process: input.process ?? "fdm",
      bboxXmm: input.bbox.x,
      bboxYmm: input.bbox.y,
      bboxZmm: input.bbox.z,
      estimatedMinutes: input.minutes ?? 47,
    },
  });
}

export async function runWorkflow2Tests() {
  const raw = '{"event":"job.accepted","event_id":"evt_test"}';
  assert.equal(
    signWebhookBody(raw, "test-secret", 1764547200),
    "t=1764547200,v1=552acc6d66fa800ef80afde5c0a99c546066656cdac93b4178f834d212ee1d92",
  );
  const signed = signedWebhookRequest({ event: "job.accepted", event_id: "evt_test" }, "test-secret", 1764547200);
  assert.equal(signed.rawBody, raw);
  assert.equal(signed.headers["content-type"], "application/json");
  assert.equal(signed.headers["X-Layerline-Signature"], signWebhookBody(signed.rawBody, "test-secret", 1764547200));
  assert.equal("X-Layerline-Webhook-Secret" in signed.headers, false);

  assert.equal(bedFits({ bedXmm: 250, bedYmm: 210, bedZmm: 220 }, { x: 200, y: 240, z: 20 }), true);
  assert.equal(bedFits({ bedXmm: 250, bedYmm: 210, bedZmm: 220 }, { x: 240, y: 240, z: 20 }), false);
  assert.equal(bedFits({ bedXmm: 350, bedYmm: 350, bedZmm: 340 }, { x: 200, y: 200, z: 400 }), false);
  const tooTall = await planSchedule({
    id: "fit-tall",
    process: "fdm",
    bboxXmm: 200,
    bboxYmm: 200,
    bboxZmm: 400,
    estimatedMinutes: 10,
  });
  assert.deepEqual(tooTall, { error: "no_fitting_machine" });

  const prusa = await machineByName("Prusa MK4");
  const voron = await machineByName("Voron 2.4");
  const ender = await machineByName("Ender-3 V2");

  await withMachineStatus(
    async () => {
      await prisma.machine.update({ where: { id: prusa.id }, data: { status: "online" } });
      await prisma.machine.update({ where: { id: voron.id }, data: { status: "offline" } });
      await prisma.machine.update({ where: { id: ender.id }, data: { status: "offline" } });
    },
    async () => {
      const rotated = await planSchedule({
        id: "fit-rotated",
        process: "fdm",
        bboxXmm: 200,
        bboxYmm: 240,
        bboxZmm: 20,
        estimatedMinutes: 10,
      });
      assert.ok(!("error" in rotated));
      if (!("error" in rotated)) assert.equal(rotated.machineId, prusa.id);

      const tooWide = await planSchedule({
        id: "fit-wide",
        process: "fdm",
        bboxXmm: 300,
        bboxYmm: 300,
        bboxZmm: 40,
        estimatedMinutes: 10,
      });
      assert.deepEqual(tooWide, { error: "no_fitting_machine" });
    },
  );

  await withMachineStatus(
    async () => {
      await prisma.machine.update({ where: { id: prusa.id }, data: { status: "offline" } });
      await prisma.machine.update({ where: { id: voron.id }, data: { status: "offline" } });
      await prisma.machine.update({ where: { id: ender.id }, data: { status: "online" } });
    },
    async () => {
      const hidden = await planSchedule({
        id: "fit-offline-only",
        process: "fdm",
        bboxXmm: 200,
        bboxYmm: 240,
        bboxZmm: 20,
        estimatedMinutes: 10,
      });
      assert.deepEqual(hidden, { error: "no_fitting_machine" });
    },
  );

  await withMachineStatus(
    async () => {
      await prisma.machine.update({ where: { id: prusa.id }, data: { status: "offline" } });
      await prisma.machine.update({ where: { id: voron.id }, data: { status: "online" } });
      await prisma.machine.update({ where: { id: ender.id }, data: { status: "online" } });
    },
    async () => {
      const tall = await planSchedule({
        id: "fit-offline",
        process: "fdm",
        bboxXmm: 40,
        bboxYmm: 36,
        bboxZmm: 58,
        estimatedMinutes: 10,
      });
      assert.ok(!("error" in tall));
      if (!("error" in tall)) assert.notEqual(tall.machineId, prusa.id);
      const wide = await planSchedule({
        id: "fit-voron",
        process: "fdm",
        bboxXmm: 300,
        bboxYmm: 300,
        bboxZmm: 40,
        estimatedMinutes: 10,
      });
      assert.ok(!("error" in wide));
      if (!("error" in wide)) assert.equal(wide.machineId, voron.id);
    },
  );

  await withMachineStatus(
    async () => {
      await prisma.machine.updateMany({ where: { type: "fdm", id: { not: voron.id } }, data: { status: "offline" } });
      await prisma.machine.update({ where: { id: voron.id }, data: { status: "online" } });
    },
    async () => {
      const first = await acceptedJob({ sessionId: "slot-a", bbox: { x: 40, y: 36, z: 58 }, minutes: 47 });
      await dispatchJobAccepted(first.id);
      const queued1 = await prisma.job.findUniqueOrThrow({ where: { id: first.id } });
      assert.equal(queued1.status, "queued");
      assert.equal(queued1.machineId, voron.id);
      assert.ok(queued1.scheduledEnd && queued1.scheduledStart);
      assert.equal(queued1.scheduledEnd!.getTime() - queued1.scheduledStart!.getTime(), 47 * 60_000);

      const second = await acceptedJob({ sessionId: "slot-b", bbox: { x: 40, y: 36, z: 58 }, minutes: 15 });
      await dispatchJobAccepted(second.id);
      const queued2 = await prisma.job.findUniqueOrThrow({ where: { id: second.id } });
      assert.equal(queued2.machineId, voron.id);
      assert.equal(queued2.scheduledStart?.getTime(), queued1.scheduledEnd?.getTime());
      assert.equal(queued2.scheduledEnd!.getTime() - queued2.scheduledStart!.getTime(), 15 * 60_000);

      const catalog = await machineCatalog({ onlineOnly: true });
      assert.ok(catalog.every((row) => row.status === "online"));
      assert.equal(catalog.some((row) => row.name === "Ender-3 V2"), false);
      const listed = catalog.find((row) => row.id === voron.id);
      assert.equal(listed?.queue_end, queued2.scheduledEnd?.toISOString());
      assert.equal(listed?.busy_until, listed?.queue_end);
      assert.ok(listed?.queue.some((row) => row.job_id === second.id && row.scheduled_end === queued2.scheduledEnd?.toISOString()));

      const response = await listMachines(
        new Request("http://localhost/api/machines?online=1", {
          headers: { "x-layerline-webhook-secret": "test-secret" },
        }),
      );
      assert.equal(response.status, 200);
      const body = (await response.json()) as { machines: Array<{ id: string; queue_end: string | null }> };
      assert.equal(body.machines.find((row) => row.id === voron.id)?.queue_end, queued2.scheduledEnd?.toISOString());
    },
  );

  const original = await acceptedJob({ sessionId: "requeue", bbox: { x: 40, y: 36, z: 58 } });
  await dispatchJobAccepted(original.id);
  const queued = await prisma.job.findUniqueOrThrow({ where: { id: original.id } });
  const firstMachine = queued.machineId;
  const moved = await markFailed(original.id, "Layer shift, part lifted");
  assert.equal(moved?.status, "queued");
  assert.ok(moved?.machineId);
  assert.notEqual(moved?.machineId, firstMachine);
  const requeueEvent = await prisma.jobEvent.findFirst({
    where: { jobId: original.id, type: "schedule_callback" },
    orderBy: { createdAt: "desc" },
  });
  assert.match(requeueEvent?.reason ?? "", /Requeued after a failure/);

  await withMachineStatus(
    async () => {
      await prisma.machine.updateMany({ where: { type: "fdm", id: { not: prusa.id } }, data: { status: "offline" } });
      await prisma.machine.update({ where: { id: prusa.id }, data: { status: "online" } });
    },
    async () => {
      const only = await acceptedJob({ sessionId: "requeue-same", bbox: { x: 40, y: 30, z: 20 } });
      await dispatchJobAccepted(only.id);
      const again = await markFailed(only.id, "Nozzle clog");
      assert.equal(again?.status, "queued");
      assert.equal(again?.machineId, prusa.id);
      const reason = await prisma.jobEvent.findFirst({
        where: { jobId: only.id, type: "schedule_callback" },
        orderBy: { createdAt: "desc" },
      });
      assert.match(reason?.reason ?? "", /Prusa MK4/);
    },
  );

  const huge = await acceptedJob({ sessionId: "nofit", bbox: { x: 4000, y: 4000, z: 4000 } });
  await dispatchJobAccepted(huge.id);
  const parked = await prisma.job.findUniqueOrThrow({ where: { id: huge.id } });
  assert.equal(parked.status, "failed");
  assert.equal(parked.machineId, null);
  assert.match(parked.failureReason ?? "", /No online FDM machine fits 4000 × 4000 × 4000 mm/);
  const parkedEvent = await prisma.jobEvent.findFirst({ where: { jobId: huge.id, type: "schedule_callback" } });
  assert.match(parkedEvent?.reason ?? "", /was not queued/);

  const retryJob = await acceptedJob({ sessionId: "nofit-retry", bbox: { x: 5000, y: 5000, z: 5000 } });
  const rejected = await applyScheduleCallback(retryJob.id, { event_id: "evt_nofit_retry" });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.statusCode, 422);
  assert.equal(rejected.error, "no_fitting_machine");
  assert.equal(await prisma.webhookEvent.findUnique({ where: { eventId: "evt_nofit_retry" } }), null);
  await prisma.job.update({
    where: { id: retryJob.id },
    data: { status: "accepted", bboxXmm: 40, bboxYmm: 40, bboxZmm: 40, failureReason: null },
  });
  const retried = await applyScheduleCallback(retryJob.id, { event_id: "evt_nofit_retry" });
  assert.equal(retried.ok, true);
  assert.equal(retried.idempotent, false);
  assert.equal(retried.status, "queued");

  const booked = await prisma.job.findUniqueOrThrow({ where: { id: retryJob.id } });
  const replay = await applyScheduleCallback(retryJob.id, {
    event_id: booked.scheduleEventId!,
    machine_id: voron.id,
    scheduled_start: new Date(Date.now() + 3_600_000).toISOString(),
    scheduled_end: new Date(Date.now() + 7_200_000).toISOString(),
    reason: "should be ignored",
  });
  assert.equal(replay.idempotent, true);
  assert.equal(replay.statusCode, 200);
  const untouched = await prisma.job.findUniqueOrThrow({ where: { id: retryJob.id } });
  assert.equal(untouched.machineId, booked.machineId);
  assert.equal(untouched.scheduledStart?.toISOString(), booked.scheduledStart?.toISOString());
  assert.equal(untouched.status, "queued");

  assert.equal(webhookAuthorized("wrong-secret"), false);
  assert.equal(webhookAuthorized(null), false);
  const denied = await schedulePatch(
    new Request("http://localhost/api/jobs/x/schedule", {
      method: "PATCH",
      headers: { "content-type": "application/json", "x-layerline-webhook-secret": "wrong-secret" },
      body: JSON.stringify({ event_id: "evt_bad_secret", machine_id: prusa.id }),
    }),
    { params: Promise.resolve({ id: retryJob.id }) },
  );
  assert.equal(denied.status, 401);
  const deniedBody = (await denied.json()) as { error?: string };
  assert.equal(deniedBody.error, "unauthorized");
  assert.equal(await prisma.webhookEvent.findUnique({ where: { eventId: "evt_bad_secret" } }), null);
  assert.equal((await prisma.job.findUniqueOrThrow({ where: { id: retryJob.id } })).machineId, booked.machineId);

  const missing = await listMachines(
    new Request("http://localhost/api/machines?online=1", {
      headers: { "x-layerline-webhook-secret": "nope" },
    }),
  );
  assert.equal(missing.status, 401);

  const calls: Array<{ url: string; method: string; body: string | null; print: string | null }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const form = init?.body instanceof FormData ? init.body : null;
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : null,
      print: form ? String(form.get("print") ?? "") : null,
    });
    return new Response("ok", { status: 200 });
  };
  const sliceStl = async () => ({ gcode: Buffer.from("G1 X1 Y1\n"), slicer: "prusa-slicer" });
  const stl = Buffer.from(`solid layerline\n${"  facet normal 0 0 1\n".repeat(8)}endsolid layerline\n`);
  const target = {
    name: "Voron 2.4",
    printerApiUrl: "https://printer.example",
    printerApiKey: "secret-key",
    printerKind: "moonraker",
  };
  process.env.PRINTER_BRIDGE_MODE = "live";
  try {
    const moon = await startPrinter(target, { process: "fdm", stl, filename: "layerline-demo" }, { fetchImpl, sliceStl });
    assert.match(moon.detail, /moonraker/);
    assert.deepEqual(
      calls.map((call) => `${call.method} ${call.url}`),
      ["POST https://printer.example/server/files/upload", "POST https://printer.example/printer/print/start"],
    );
    assert.match(calls[1].body ?? "", /layerline-demo\.gcode/);

    calls.length = 0;
    await startPrinter(
      { ...target, printerKind: "octoprint" },
      { process: "fdm", stl, filename: "layerline-demo" },
      { fetchImpl, sliceStl },
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://printer.example/api/files/local");
    assert.equal(calls[0].print, "true");

    calls.length = 0;
    await startPrinter(
      { ...target, printerKind: "prusalink" },
      { process: "fdm", stl, filename: "layerline-demo" },
      { fetchImpl, sliceStl },
    );
    assert.equal(calls[0].method, "PUT");
    assert.match(calls[0].url, /\/api\/v1\/files\/local\/layerline-demo\.gcode$/);
    assert.equal(calls[1].url, "https://printer.example/api/v1/job");
    assert.match(calls[1].body ?? "", /"command":"start"/);

    await assert.rejects(
      () => startPrinter({ ...target, printerKind: "bambu" }, { process: "fdm", stl, filename: "x" }, { fetchImpl, sliceStl }),
      /Bambu/,
    );
    await assert.rejects(
      () => startPrinter({ ...target, printerApiKey: null }, { process: "fdm", stl, filename: "x" }, { fetchImpl, sliceStl }),
      /API URL and key/,
    );

    const liveJob = await prisma.job.create({
      data: {
        sessionId: "bridge",
        prompt: "live start",
        status: "queued",
        process: "fdm",
        machineId: prusa.id,
        bboxXmm: 10,
        bboxYmm: 10,
        bboxZmm: 10,
        estimatedMinutes: 5,
        scheduledStart: new Date(),
        scheduledEnd: new Date(Date.now() + 60_000),
        stlData: new Uint8Array(stl),
      },
    });
    await assert.rejects(() => startJob(liveJob.id), /API URL and key/);
    const stillQueued = await prisma.job.findUniqueOrThrow({ where: { id: liveJob.id } });
    assert.equal(stillQueued.status, "queued");
    const bridgeEvent = await prisma.jobEvent.findFirst({ where: { jobId: liveJob.id, type: "bridge_error" } });
    assert.match(bridgeEvent?.reason ?? "", /API URL and key/);
  } finally {
    process.env.PRINTER_BRIDGE_MODE = "simulated";
  }

  const beforeSeed = await prisma.machine.count();
  const beforeMaterials = await prisma.material.count();
  const prusaRow = await prisma.machine.findFirstOrThrow({ where: { name: "Prusa MK4" } });
  await prisma.machine.update({ where: { id: prusaRow.id }, data: { status: "offline" } });
  await prisma.material.update({ where: { id: "pla" }, data: { ratePerUnit: 1.5 } });
  const jobBeforeSeed = await prisma.job.count();
  const firstSeed = await seedDemo(prisma);
  const secondSeed = await seedDemo(prisma);
  assert.equal(secondSeed.machinesCreated, 0);
  assert.equal(secondSeed.materialsCreated, 0);
  assert.ok(firstSeed.machinesCreated > 0);
  assert.equal(await prisma.machine.count(), beforeSeed + firstSeed.machinesCreated);
  assert.equal(await prisma.material.count(), beforeMaterials);
  assert.equal((await prisma.machine.findUniqueOrThrow({ where: { id: prusaRow.id } })).status, "offline");
  assert.equal((await prisma.material.findUniqueOrThrow({ where: { id: "pla" } })).ratePerUnit, 1.5);
  assert.equal(await prisma.job.count(), jobBeforeSeed);
  await prisma.machine.update({ where: { id: prusaRow.id }, data: { status: "online" } });
  await prisma.material.update({ where: { id: "pla" }, data: { ratePerUnit: 0.025 } });

  const simulated = await startPrinter(
    { name: "Prusa MK4", printerApiUrl: null, printerApiKey: null, printerKind: null },
    { process: "laser", stl: null, filename: "plate" },
    { fetchImpl: async () => { throw new Error("simulated mode must not call the printer"); } },
  );
  assert.equal(simulated.mode, "simulated");
  assert.match(simulated.detail, /Simulated/);
}
