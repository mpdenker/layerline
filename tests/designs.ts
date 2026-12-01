import assert from "node:assert/strict";
import { buildSolid } from "../lib/design/build";
import { parsePrompt, applyTweak } from "../lib/design/parse";
import { resultFromModel } from "../lib/design/model";
import { compileFromParams } from "../lib/design/program";
import { meshBounds as boundsOf, meshVolumeMm3 } from "../lib/design/mesh";
import { maybeDesign } from "../lib/design/llm";
import { customerCopy } from "../lib/jobs/copy";
import { toPublicJob } from "../lib/jobs/dto";
import { createDesignedJob } from "../lib/jobs/service";

function meshOf(prompt: string) {
  const parsed = parsePrompt(prompt, null);
  assert.equal(parsed.templateId, "scene");
  const mesh = buildSolid("scene", parsed.params);
  return { parsed, mesh, bounds: boundsOf(mesh), volume: meshVolumeMm3(mesh) };
}

export async function runDesignTests() {
  const logo = meshOf("a logo for my coffee shop called Nova Brew");
  assert.equal(logo.parsed.process, "fdm");
  assert.equal(logo.parsed.params.kind, "emblem");
  assert.match(String(logo.parsed.params.text), /Nova Brew/i);
  assert.match(String(logo.parsed.params.program), /NOVA/);
  assert.match(String(logo.parsed.params.program), /shield/);
  assert.match(String(logo.parsed.params.program), /"shape":"star"|cyl/);
  assert.match(String(logo.parsed.params.lead), /coffee cup/i);
  assert.equal(logo.parsed.params.disclaimer, "");
  assert.ok(logo.bounds.z > 50, `emblem should stand up, z=${logo.bounds.z}`);
  assert.ok(logo.bounds.x > 40 && logo.bounds.x < 160);
  assert.ok(logo.volume > 1000);
  assert.notEqual(logo.parsed.templateId, "bracket");

  const lions = meshOf("a sports team logo on a shelf for the Detroit Lions");
  assert.equal(lions.parsed.params.kind, "shelf_emblem");
  assert.match(String(lions.parsed.params.text), /Lions/i);
  assert.match(String(lions.parsed.params.program), /LIONS/);
  assert.match(String(lions.parsed.params.program), /keyhole/);
  assert.match(String(lions.parsed.params.disclaimer), /original/i);
  assert.match(String(lions.parsed.params.disclaimer), /trademark/i);
  assert.match(String(lions.parsed.params.lead), /shelf|keyhole|base/i);
  assert.equal(lions.parsed.process, "fdm");
  assert.ok(lions.bounds.z > 50);

  const key = meshOf("a keychain with my name Matt");
  assert.equal(key.parsed.params.kind, "keychain");
  assert.equal(key.parsed.process, "fdm");
  assert.match(String(key.parsed.params.text), /Matt/i);
  assert.match(String(key.parsed.params.program), /MATT/);
  assert.match(String(key.parsed.params.program), /"hole":"ring"/);
  assert.ok(key.bounds.z > 16, `keychain lettering should face the camera, z=${key.bounds.z}`);

  const rocket = meshOf("a phone stand shaped like a rocket");
  assert.equal(rocket.parsed.params.kind, "stand");
  assert.equal(rocket.parsed.process, "fdm");
  assert.match(String(rocket.parsed.params.title), /rocket/i);
  assert.match(String(rocket.parsed.params.lead), /nose cone/i);
  assert.ok(rocket.bounds.z > 60, `rocket should be tall, z=${rocket.bounds.z}`);

  const dragon = meshOf("a dragon figurine");
  assert.equal(dragon.parsed.params.kind, "creature");
  assert.equal(dragon.parsed.process, "resin");
  assert.notEqual(dragon.parsed.templateId, "mini_figure");
  assert.match(String(dragon.parsed.params.lead), /wings/i);
  assert.match(String(dragon.parsed.params.lead), /dragon/i);
  assert.ok(dragon.bounds.y > 28, `wings should spread, y=${dragon.bounds.y}`);
  assert.ok(dragon.bounds.x > 40);
  assert.ok(dragon.bounds.z > 25);

  assert.equal(parsePrompt("a logo", null).templateId, "scene");
  assert.notEqual(parsePrompt("a logo", null).templateId, "bracket");
  assert.equal(parsePrompt("angle bracket", null).templateId, "bracket");
  assert.equal(parsePrompt("wall hook", null).templateId, "hook");
  assert.equal(parsePrompt("GoPro mount for a 32mm bike handlebar", null).templateId, "gopro_mount");

  const bigger = applyTweak("scene", key.parsed.params, "make it bigger");
  assert.ok(Number(bigger.scale) > 1);
  const renamed = applyTweak("scene", key.parsed.params, 'make it say "Sam"');
  assert.match(String(renamed.text), /Sam/i);
  assert.match(String(renamed.program), /SAM/);
  const renamedMesh = buildSolid("scene", renamed);
  assert.ok(boundsOf(renamedMesh).x > 20);

  const solid = compileFromParams({
    program: JSON.stringify({
      v: 1,
      parts: [{ op: "extrude", shape: "rect", w: 40, h: 16, depth: 3, at: [0, 0, 1.5] }],
    }),
  });
  const engraved = compileFromParams({
    program: JSON.stringify({
      v: 1,
      parts: [{ op: "engrave", shape: "rect", w: 40, h: 16, depth: 3, text: "HI", fontSize: 8, recess: 0.8, at: [0, 0, 1.5] }],
    }),
  });
  assert.ok(meshVolumeMm3(engraved) < meshVolumeMm3(solid));
  assert.ok(engraved.positions.length > solid.positions.length);

  const fromModel = resultFromModel(
    {
      title: "Bakery badge",
      process: "fdm",
      process_reason: "A raised badge prints cleanly in PLA.",
      lead: "I'll print a round badge that reads FLOUR.",
      text: "FLOUR",
      context: "desk",
      kind: "emblem",
      stand: true,
      parts: [
        { op: "extrude", shape: "circle", w: 50, h: 50, depth: 3, at: [0, 0, 1.5] },
        { op: "text", text: "FLOUR", fontSize: 8, depth: 1.2, at: [0, 0, 3.6], maxWidth: 36, role: "label", font: "display" },
      ],
    },
    "a logo for a bakery called Flour",
    null,
  );
  assert.ok(fromModel);
  assert.equal(fromModel?.templateId, "scene");
  assert.match(String(fromModel?.params.program), /FLOUR/);
  const modelMesh = buildSolid("scene", fromModel!.params);
  assert.ok(meshVolumeMm3(modelMesh) > 100);

  const originalFetch = globalThis.fetch;
  process.env.XAI_API_KEY = "test-key";
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: "Pine mark",
                process: "fdm",
                process_reason: "Solid emblem, so FDM.",
                lead: "I'll print a pine tree badge.",
                text: "PINE",
                stand: true,
                context: "desk",
                kind: "emblem",
                parts: [
                  { op: "extrude", shape: "shield", w: 40, h: 50, depth: 3, at: [0, 0, 1.5] },
                  { op: "text", text: "PINE", fontSize: 8, depth: 1, at: [0, -8, 3.4], role: "label" },
                ],
              }),
            },
          },
        ],
      }),
    )) as typeof fetch;
  try {
    const designed = await maybeDesign("a logo of a pine tree", null);
    assert.equal(designed?.templateId, "scene");
    assert.match(String(designed?.params.title), /Pine/);
    assert.match(String(designed?.params.program), /PINE/);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.XAI_API_KEY;
  }

  console.log("design prompts", {
    logo: [logo.bounds.x, logo.bounds.y, logo.bounds.z],
    lions: [lions.bounds.x, lions.bounds.y, lions.bounds.z],
    key: [key.bounds.x, key.bounds.y, key.bounds.z],
    rocket: [rocket.bounds.x, rocket.bounds.y, rocket.bounds.z],
    dragon: [dragon.bounds.x, dragon.bounds.y, dragon.bounds.z],
  });
}

export async function runDesignJobs() {
  const prompts = [
    { prompt: "a logo for my coffee shop called Nova Brew", process: "fdm", kind: "emblem", copy: /Nova Brew/i },
    { prompt: "a sports team logo on a shelf for the Detroit Lions", process: "fdm", kind: "shelf_emblem", copy: /trademark/i },
    { prompt: "a keychain with my name Matt", process: "fdm", kind: "keychain", copy: /Matt/i },
    { prompt: "a phone stand shaped like a rocket", process: "fdm", kind: "stand", copy: /rocket/i },
    { prompt: "a dragon figurine", process: "resin", kind: "creature", copy: /dragon/i },
  ] as const;
  for (const spec of prompts) {
    const job = await createDesignedJob({ sessionId: "sess-design", prompt: spec.prompt, processOverride: null });
    assert.equal(job.status, "quoted", spec.prompt);
    assert.equal(job.templateId, "scene", spec.prompt);
    assert.equal(job.process, spec.process, spec.prompt);
    assert.equal((job.parameters as { kind?: string }).kind, spec.kind, spec.prompt);
    assert.ok(job.stlData && job.stlData.byteLength > 200, spec.prompt);
    assert.ok((job.quoteAmount ?? 0) > 0, spec.prompt);
    const copy = customerCopy(toPublicJob(job));
    assert.match(copy, spec.copy, spec.prompt);
    assert.match(copy, /revise/i, spec.prompt);
  }
}
