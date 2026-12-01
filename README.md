# Layerline

Describe a part, a sign, or a figurine. Layerline picks a process (FDM, resin, or laser), designs a real file, prices it from the materials table, and books an online machine.

Humans load machines, clear parts, and can approve or override anything the bot decides. No payment is collected — checkout is a labeled mock that accepts the job.

## Architecture

```mermaid
flowchart TB
C[Customer prompt] -->|POST /api/jobs| API[Next.js API]
API -->|job.created| W1[Grok Bot W1: design]
W1 --> P{Pick process}
P -->|functional| F[FDM: OpenSCAD to STL]
P -->|fine detail| R[Resin: same model, resin pricing]
P -->|flat| L[Laser: Grok-written SVG]
F --> Q[Printability + quote]
R --> Q
L --> Q
Q -->|PATCH /design| API
API --> S[Customer quote page]
S -->|Accept| API
API -->|job.accepted / job.failed| W2[Grok Bot W2: schedule]
W2 -->|PATCH /schedule| API
API --> B[Staff board]
B -->|Mark failed| API
B -->|Start print, bonus| PR[Printer API via tunnel]
B -->|Mark done| N[Ready for pickup + notify]
```

One Next.js app (App Router, TypeScript), Prisma, Tailwind, and three.js / react-three-fiber.

When `DESIGN_WEBHOOK_URL` or `SCHEDULE_WEBHOOK_URL` is unset, the app runs the same design or scheduling work in-process and applies it through the same callback functions the PATCH routes use. The shop works end to end with no external services.

## Setup

```bash
cp .env.example .env
npm install
npx prisma db push
npm run db:seed
npm run dev
```

Open http://localhost:3000. Staff board: http://localhost:3000/staff (password is `STAFF_PASSWORD`, example `layerline-demo`).

Demo prompts:

- `GoPro mount for a 32mm bike handlebar` → FDM, slide-on collar, STL
- `walnut-look nameplate for Ross Fab Club` → laser, SVG, extruded plate in the viewer
- `28mm wizard miniature` → resin

Edit a design from the 3D page (“make it 40mm”) and it regenerates.

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | `file:./dev.db` locally. Postgres URL on Vercel. |
| `DIRECT_URL` | no | Direct Postgres URL for `prisma db push` when `DATABASE_URL` is pooled. `POSTGRES_URL_NON_POOLING` is an alias. |
| `SEED_ON_BUILD` | no | Vercel only. Unset or `1` inserts missing demo rows. `0` skips the seed. |
| `STAFF_PASSWORD` | yes | Shared staff password. |
| `LAYERLINE_WEBHOOK_SECRET` | yes for callbacks | Shared secret. Inbound header `X-Layerline-Webhook-Secret`. Outbound HMAC `X-Layerline-Signature`. |
| `DESIGN_WEBHOOK_URL` | no | `job.created` POST target. Empty = local design fallback. |
| `SCHEDULE_WEBHOOK_URL` | no | `job.accepted` and `job.failed` POST target. Empty = local scheduler. |
| `APP_BASE_URL` | no | Origin written into `callback.url`. Defaults to `http://localhost:3000`. |
| `XAI_API_KEY` | no | Direct xAI key when the AI Gateway is not used. `GROK_API_KEY` is an alias. Empty uses the built-in designer. |
| `XAI_MODEL` | no | Direct xAI model. Defaults to `grok-3-latest`. |
| `AI_GATEWAY_API_KEY` | no | AI Gateway key for local runs. Vercel deployments authenticate with OIDC and do not need this. |
| `LAYERLINE_MODEL` | no | AI Gateway model id. Defaults to `google/gemini-3.5-flash`. |
| `LAYERLINE_DISABLE_GATEWAY` | no | Set to `1` to skip the AI Gateway. |
| `PRINTER_BRIDGE_MODE` | no | `simulated` (default) or `live`. Live slices and uploads; simulated never calls a printer. |
| `SLICER_BIN` | no | PrusaSlicer or OrcaSlicer binary. Empty searches PATH. |
| `SLICER_PROFILE` | no | Extra slicer ini loaded after the generated bed profile. |
| `PRUSALINK_STORAGE` | no | PrusaLink storage in the upload path. Default `local`. |
| `GROK_API_KEY` | no | Alias of `XAI_API_KEY`. |
| `LAYERLINE_DISABLE_OPENSCAD` | no | Set to `1` to skip the OpenSCAD binary and use the JS mesh. |

## Status machine

`received` → `designing` → `quoted` → `accepted` → `queued` → `printing` → `ready_for_pickup`

Terminal side states: `failed`, `cancelled`.

- `POST /api/jobs` creates the row as `received`, moves it to `designing`, and dispatches `job.created`.
- A successful design callback moves `designing` → `quoted`.
- Checkout moves `quoted` → `accepted` and dispatches `job.accepted`.
- A successful schedule callback moves `accepted` or `failed` → `queued`.
- Staff **Start print** moves `queued` → `printing`.
- Staff **Mark failed** moves `printing` or `queued` → `failed` and dispatches `job.failed` (the scheduler requeues onto the next free fitting machine and records why).
- If no online machine of that type fits, the job stays `failed`, `failureReason` says so, and a `schedule_callback` event is written. The webhook `event_id` is not consumed, so the same id can be retried after a machine comes online or the part changes.
- Staff **Mark done** moves `printing` → `ready_for_pickup` and writes an in-app customer notice.
- Customer **Cancel** is allowed before `printing`.

`job.failed` is only the print-failure webhook. A design error sets `failed` with a `design_error` event and does **not** call the schedule webhook.

## Schema

Prisma models in `prisma/schema.prisma`. Do not rename these fields; add columns if you must.

### Job

`prompt`, `process` (`fdm` \| `resin` \| `laser`), `processReason`, `processOverride`, `templateId`, `parameters` (JSON), `svgSource`, `stlData` (bytes), `bboxXmm` / `bboxYmm` / `bboxZmm`, `massG`, `volumeMl`, `cutAreaCm2`, `estimatedMinutes`, quote scalars (`materialCost`, `machineCost`, `handlingCost`, `markup`, `minimumOrder`, `quoteAmount`), `assumptions`, `quoteLines`, `printabilityNotes`, `machineId`, `scheduledStart`, `scheduledEnd`, `status`, `inCart`, `failureReason`, `designEventId`, `scheduleEventId`.

### Machine

`type` (`fdm` \| `resin` \| `laser`), `bedXmm`, `bedYmm`, `bedZmm`, `status` (`online` \| `offline`), nullable `printerApiUrl`, nullable `printerApiKey`, nullable `printerKind` (`octoprint` \| `moonraker` \| `prusalink`).

### Material

Per-process rates. Pricing reads this table.

| id | process | unit | rate | machine | handling | markup | minimum |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `pla` | fdm | g | $0.025 | $10/h | $2 | 2.0× | $15 |
| `resin-basic` | resin | ml | $0.05 | $8/h | $4 | 2.0× | $20 |
| `birch` | laser | cm² | $0.01 | $30/h | $2 | 2.0× | $12 |
| `acrylic` | laser | cm² | $0.03 | $30/h | $2 | 2.0× | $12 |

Resin and laser rows carry an `assumption` string. Those rates are labeled placeholders on the quote.

Money rounding, in order: round material, machine, and handling to cents; cost = round(sum); marked = round(cost × markup); quote = max(marked, minimum).

Example locked by `tests/suite.ts`: 9.4 g PLA, 47 min → material $0.24, machine $7.83, handling $2.00, cost $10.07, quote $20.14.

### JobEvent

`type`, `actor` (`customer` \| `staff` \| `bot` \| `system`), `reason`, `payload`, `createdAt`.

### WebhookEvent

Primary key `eventId`. One row per committed design or schedule callback. Duplicate `event_id` is a no-op.

## Webhook contract

This is the stable interface for Grok Bot routines. Code: `lib/webhooks/payloads.ts`, `lib/webhooks/apply.ts`, `lib/webhooks/dispatch.ts`. Scheduling math: `lib/scheduling/schedule.ts`.

### Auth

Inbound `PATCH` callbacks send the shared secret itself. The comparison is constant-time. Missing or wrong secret → `401`:

```
X-Layerline-Webhook-Secret: <LAYERLINE_WEBHOOK_SECRET>
```

```json
{ "ok": false, "error": "unauthorized" }
```

Outbound `job.*` POSTs do not send that header. The receiver is a third-party URL, and a copy of the secret in the request would let that host call `PATCH /design` and `PATCH /schedule`. The routine already has `LAYERLINE_WEBHOOK_SECRET` configured, so it can verify the signature and call back without us handing the secret over.

Every outbound POST is `content-type: application/json`. The body bytes are exactly `JSON.stringify` of the payload, and those same bytes are what the signature covers:

```
X-Layerline-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">
```

`t` is Unix time in seconds. The HMAC key is `LAYERLINE_WEBHOOK_SECRET`, the message is the UTF-8 string `t` + `.` + the raw body, and `v1` is lowercase hex. A known vector is secret `test-secret`, `t=1764547200`, body `{"event":"job.accepted","event_id":"evt_test"}`, `v1=552acc6d66fa800ef80afde5c0a99c546066656cdac93b4178f834d212ee1d92`.

### Idempotency

Each outbound delivery has an `event_id` (`evt_` + UUID). The callback **echoes that same `event_id`** in the PATCH body.

- The id is stored in `WebhookEvent` only after the transition commits.
- Replaying a committed `event_id` returns `200` and does not change the job:

```json
{ "ok": true, "idempotent": true, "event_id": "evt_…", "job_id": "…", "status": "quoted" }
```

- A rejected attempt (validation, wrong status, machine cannot fit) does **not** consume the id, so the same id can be retried after the cause is fixed.
- A different body with an already committed id is ignored.

### `job.created` → `DESIGN_WEBHOOK_URL`

Fired when a job enters `designing` (new request, edit, or process switch).

```json
{
  "event": "job.created",
  "event_id": "evt_8f0c…",
  "sent_at": "2026-12-01T18:00:00.000Z",
  "job": {
    "id": "cm…",
    "prompt": "GoPro mount for a 32mm bike handlebar",
    "process_override": null,
    "status": "designing",
    "created_at": "2026-12-01T18:00:00.000Z"
  },
  "materials": [
    {
      "id": "pla",
      "process": "fdm",
      "name": "PLA",
      "unit": "g",
      "rate_per_unit": 0.025,
      "machine_rate_per_hour": 10,
      "handling_fee": 2,
      "markup": 2,
      "minimum_order": 15,
      "density": 1.24,
      "assumption": null,
      "is_default": true
    }
  ],
  "callback": {
    "method": "PATCH",
    "path": "/api/jobs/cm…/design",
    "url": "http://localhost:3000/api/jobs/cm…/design"
  }
}
```

`process_override` is `null` or `"fdm"` | `"resin"` | `"laser"`.

### `PATCH /api/jobs/:id/design`

Echo `event_id`. Send as much of the design as you computed. Omitted quote or file fields are filled by the server from `template_id` + `parameters`, or by re-running the local generator on the stored prompt. Explicit numeric fields are kept.

```json
{
  "event_id": "evt_8f0c…",
  "process": "fdm",
  "process_reason": "A clamp-on handlebar mount is a functional part, so FDM in PLA is the right process.",
  "template_id": "gopro_mount",
  "parameters": { "bar_diameter_mm": 32 },
  "svg_source": null,
  "bbox_mm": { "x": 40, "y": 36, "z": 58 },
  "mass_g": 9.4,
  "volume_ml": null,
  "cut_area_cm2": null,
  "estimated_minutes": 47,
  "material_id": "pla",
  "material_cost": 0.24,
  "machine_cost": 7.83,
  "handling_cost": 2,
  "markup": 2,
  "minimum_order": 15,
  "quote_amount": 20.14,
  "assumptions": ["PLA is priced at $0.025/g from the materials table."],
  "printability_notes": "Fits the Prusa MK4 bed.",
  "stl_base64": null,
  "svg_text": null
}
```

Required: `event_id`. When `process` and `quote_amount` are both present, those values (and any sibling metrics you sent) are authoritative. `stl_base64` or `svg_text` is stored when present; otherwise the server generates a file from the template.

Success: `200` `{ "ok": true, "idempotent": false, "event_id", "job_id", "status": "quoted" }`.

Errors:

| HTTP | `error` | When |
| --- | --- | --- |
| 400 | `invalid_body` | Zod failure |
| 401 | `unauthorized` | Secret |
| 404 | `not_found` | Unknown job |
| 409 | `job_not_designing` | Status is not `designing` and this `event_id` is new |

### `job.accepted` and `job.failed` → `SCHEDULE_WEBHOOK_URL`

Both use one shape. `failure` is `null` on accept.

```json
{
  "event": "job.accepted",
  "event_id": "evt_1ab2…",
  "sent_at": "2026-12-01T18:05:00.000Z",
  "job": {
    "id": "cm…",
    "prompt": "GoPro mount for a 32mm bike handlebar",
    "process": "fdm",
    "status": "accepted",
    "template_id": "gopro_mount",
    "material_id": "pla",
    "bbox_mm": { "x": 40, "y": 36, "z": 58 },
    "estimated_minutes": 47,
    "mass_g": 9.4,
    "volume_ml": null,
    "cut_area_cm2": null
  },
  "failure": null,
  "machines": [
    {
      "id": "cm…",
      "name": "Prusa MK4",
      "type": "fdm",
      "status": "online",
      "bed_mm": { "x": 250, "y": 210, "z": 220 },
      "busy_until": null
    }
  ],
  "callback": {
    "method": "PATCH",
    "path": "/api/jobs/cm…/schedule",
    "url": "http://localhost:3000/api/jobs/cm…/schedule"
  }
}
```

`job.failed` sets `event` to `"job.failed"`, `job.status` to `"failed"`, and:

```json
"failure": {
  "reason": "Layer shift, part lifted",
  "previous_machine_id": "cm…",
  "actor": "staff"
}
```

An external scheduler can pick a machine from this body alone:

| Need | Field |
| --- | --- |
| Event id to echo | `event_id` |
| Job | `job.id` |
| Process / machine type | `job.process` (`fdm`, `resin`, or `laser`) |
| Part size | `job.bbox_mm` (`x`, `y`, `z` in millimetres) |
| Duration | `job.estimated_minutes` |
| Failed machine and reason | `failure.previous_machine_id` and `failure.reason` on `job.failed` only. `failure` is `null` on `job.accepted`. |
| Where to book it | `callback.url` (`PATCH` that path with the same `event_id`) |
| Which machine is free | `machines[]`: `id`, `type`, `status`, `bed_mm`, `busy_until` |

`machines` includes every machine, online and offline. `busy_until` is the latest `scheduledEnd` of that machine’s `queued` or `printing` jobs, or `null`. Slot the next job at `busy_until` when it is in the future, otherwise at the current time. Only an online machine of `job.process` whose bed fits `job.bbox_mm` is legal.

A part fits a machine when Z ≤ bed Z and X/Y fit in either rotation. Laser `bedZmm` is the maximum sheet thickness.

### `PATCH /api/jobs/:id/schedule`

```json
{
  "event_id": "evt_1ab2…",
  "machine_id": "cm…",
  "scheduled_start": "2026-12-01T18:06:00.000Z",
  "scheduled_end": "2026-12-01T18:53:00.000Z",
  "reason": "Earliest online FDM bed that fits. Slotted after the previous job on Prusa MK4."
}
```

`event_id` is required. If `machine_id` or the timestamps are omitted, the server fills them with `lib/scheduling/schedule.ts` (earliest fitting online machine, skipping `failure.previous_machine_id` when another machine fits). `reason` is stored on the `schedule_callback` job event.

The machine must exist, be `online`, match `job.process`, and fit the bounding box. Otherwise `422` and the event id is not consumed.

```json
{ "ok": false, "error": "machine_cannot_fit", "event_id": "evt_…", "job_id": "…" }
```

Other schedule errors: `machine_offline`, `machine_type_mismatch`, `not_found`, `no_fitting_machine`, `missing_geometry`, `job_not_schedulable` (status is not `accepted` or `failed`).

`no_fitting_machine` and `missing_geometry` also park the job in `failed` with `failureReason` explaining why. That attempt does not consume `event_id`.

### Scheduler read API

Grok Bot W2 can re-read the floor before it chooses a machine. The `job.accepted` / `job.failed` payload already includes every machine and `busy_until`. This endpoint is the same data, limited to machines that can be booked, plus each queued end:

`GET /api/machines?online=1`

Header: `X-Layerline-Webhook-Secret`. A wrong secret is `401` and does not consult the staff cookie. Omit the header to use the staff cookie instead (the board does not need this route).

```json
{
  "machines": [
    {
      "id": "cm…",
      "name": "Prusa MK4",
      "type": "fdm",
      "status": "online",
      "bed_mm": { "x": 250, "y": 210, "z": 220 },
      "busy_until": "2026-12-01T18:53:00.000Z",
      "queue_end": "2026-12-01T18:53:00.000Z",
      "queue": [
        { "job_id": "cm…", "status": "queued", "scheduled_end": "2026-12-01T18:53:00.000Z" }
      ]
    }
  ]
}
```

`queue_end` and `busy_until` are the latest `scheduled_end` among that machine's `queued` and `printing` jobs, or `null`. Slot the next job at `queue_end` when it is in the future, otherwise at the current time. Only an online machine whose bed fits the part (Z, and X/Y in either rotation) is legal. API keys are never included.

Without `?online=1`, the same route returns offline machines too.

Success sets status to `queued`:

```json
{ "ok": true, "idempotent": false, "event_id": "evt_…", "job_id": "…", "status": "queued" }
```

### Local fallback

| URL unset | In-process behavior |
| --- | --- |
| `DESIGN_WEBHOOK_URL` | `lib/design/pipeline.ts` builds STL (OpenSCAD if `openscad` is on `PATH`, otherwise a pure-JS mesh) or SVG, prices it, then applies the design callback with the outbound `event_id`. |
| `SCHEDULE_WEBHOOK_URL` | `lib/scheduling/schedule.ts` picks a machine and applies the schedule callback with the outbound `event_id`. |

If a URL is set, the app POSTs and does **not** also run the fallback (so a slow bot is not double-applied). A failed POST is logged on the job and the status stays `designing` or `accepted` / `failed` until a callback arrives.

Parser: `XAI_API_KEY` or `GROK_API_KEY` → xAI chat completions, JSON template choice. Any error, or no key → keyword parser in `lib/design/parse.ts`. The two demo prompts are covered by the keyword parser.

## HTTP surface

Customer session cookie: `ll_session` (httpOnly). Staff cookie: `ll_staff`.

| Method | Path | Who |
| --- | --- | --- |
| POST | `/api/jobs` | Customer. Body `{ prompt, process_override? }`. |
| GET | `/api/jobs` | Customer’s jobs, or all jobs with the staff cookie. |
| GET | `/api/jobs/:id` | Owner or staff. |
| POST | `/api/jobs/:id/revise` | Owner. Body `{ message?, process_override? }`. Re-enters `designing`. |
| POST | `/api/jobs/:id/cancel` | Owner, before printing. |
| POST | `/api/jobs/:id/cart` | Owner. Body `{ in_cart: true \| false }`. |
| GET | `/api/jobs/:id/file?kind=stl\|svg` | Owner or staff. Download. |
| PATCH | `/api/jobs/:id/design` | Webhook secret. |
| PATCH | `/api/jobs/:id/schedule` | Webhook secret. |
| POST | `/api/checkout` | Owner. Accepts every quoted cart line and fires `job.accepted`. |
| POST | `/api/chat` | Owner. Body `{ message, process_override?, conversation_id?, job_id? }`. |
| GET | `/api/machines` | Webhook secret **or** staff cookie. `?online=1` limits the list to online machines and includes `queue_end`. No API keys. |
| POST | `/api/staff/login` | `{ password }`. |
| POST | `/api/staff/logout` | Staff. |
| POST | `/api/staff/jobs/:id/start` | Staff. Start print. |
| POST | `/api/staff/jobs/:id/fail` | Staff. Body `{ reason }`. |
| POST | `/api/staff/jobs/:id/done` | Staff. |
| POST | `/api/staff/jobs/:id/approve` | Staff. |
| POST | `/api/staff/jobs/:id/reprint` | Staff. |
| POST | `/api/staff/jobs/:id/machine` | Staff. Body `{ machine_id, reason? }`. |
| POST | `/api/staff/machines` | Staff. Create. |
| PATCH | `/api/staff/machines/:id` | Staff. `{ status }` or editable fields. |

Staff UI lives under `app/staff`. Queue actions call the routes above. Scheduling decisions live in `lib/scheduling`, not in the page. The override list is online machines of the job's type whose bed fits.

## Screens

Customer: chat front page (process override Auto / FDM / Resin / Laser), 3D quote (orbit, zoom, spin, reset camera, in-use scene when one exists, quote breakdown, Add to cart, Edit), cart, mock checkout, job status, my jobs.

Staff: shared-password login, queue grouped by machine type, job detail (approve, reprint, override machine, download, bot reason, event log), machines (add, online/offline).

## Printer bridge

`lib/printer/bridge.ts` and `lib/printer/slice.ts`. **Start print** always moves a `queued` job to `printing` in `simulated` mode (the default) and records that the printer was not called. Simulated mode is what a Vercel deploy uses.

`PRINTER_BRIDGE_MODE=live` requires `printerApiUrl`, `printerApiKey`, and `printerKind` on the machine. The URL is the public tunnel (Cloudflare Tunnel or ngrok) in front of the printer. Missing any of those leaves the job `queued`, writes a `bridge_error` job event, and the queue board shows the message.

Live FDM path:

1. Use the STL stored on the job. If it is missing, run OpenSCAD for that template first.
2. Slice with PrusaSlicer or OrcaSlicer (`SLICER_BIN`, otherwise the first of those names on `PATH`). The bridge writes a bed-sized FFF profile and loads `SLICER_PROFILE` after it when set.
3. Upload the G-code and start the print:
   - `moonraker` — `POST {url}/server/files/upload`, then `POST {url}/printer/print/start` with `{ "filename" }` and header `X-Api-Key`
   - `octoprint` — `POST {url}/api/files/local` multipart `print=true`, header `X-Api-Key`
   - `prusalink` — `PUT {url}/api/v1/files/{PRUSALINK_STORAGE}/{file}` then `POST {url}/api/v1/job` `{ "command": "start" }`, header `X-Api-Key`

Resin and laser jobs are not sent to a G-code slicer. Start them in simulated mode. Bambu is rejected. A live call that fails leaves the job `queued` and surfaces the error on the board.

## Design files

Templates in `lib/design/catalog.ts`. OpenSCAD sources in `cad/templates`. The JS mesh builder is the path used on Vercel, where OpenSCAD is not installed. STL and SVG bytes are stored on the job so a serverless deploy does not depend on local disk.

Laser plates are real SVG (cut outline + glyph paths from Inter). The viewer extrudes that plate; FDM and resin load the STL. In-use scenes are procedural meshes (handlebar, door, mug, panel, wall, desk, table).

## Deploy

The step-by-step checklist is `DEPLOY.md`: env vars, how to generate the staff password and webhook secret, `APP_BASE_URL`, `PRINTER_BRIDGE_MODE=simulated`, `LAYERLINE_DISABLE_OPENSCAD=1`, and the post-deploy smoke test.

Vercel runs `npm run vercel-build` (`vercel.json`). That command requires a Postgres `DATABASE_URL`, generates the Prisma client with `provider = "postgresql"` from a temporary copy of the schema, runs `prisma db push` without `--accept-data-loss`, then seeds. The committed schema stays `sqlite` for local dev and tests. No model changes.

The seed inserts the four materials and the demo machines (two online of each type, plus one offline FDM machine) only when that id or name is missing. It never updates or deletes, so a redeploy cannot reset a machine or wipe jobs. Set `SEED_ON_BUILD=0` to skip it. Local `npm run build` does not push or seed.

`LAYERLINE_DISABLE_OPENSCAD=1` (or a missing `openscad` binary) still designs and quotes: FDM and resin use the JS mesh, laser uses the SVG plate. Leave the design and schedule webhook URLs empty and that work runs in the request.

OpenSCAD and the slicer are not on Vercel's image. Live slicing needs a host with PrusaSlicer or OrcaSlicer on `PATH` and a tunneled printer.

## Tests

```bash
npm test
```

Covers the pricing example, both demo prompts, a revision, mesh/SVG generation, scheduling (fit, slotting, requeue, idempotency, bad secret), the machine catalog, and the printer bridge request shapes.

## What is stubbed

- Checkout does not charge a card. The confirm screen says so.
- The live printer bridge slices only when PrusaSlicer or OrcaSlicer is installed. Vercel stays on simulated mode.
- Resin and laser dollar rates are placeholders stored on the material rows and labeled on the quote.
- xAI parsing is optional. The keyword parser is the default.
