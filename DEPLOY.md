# Deploy Layerline on Vercel

After this branch and the shop branch are on `main`, import `mpdenker/layerline` into a Vercel project, set the env vars below, and deploy. The Vercel build creates the Postgres tables and inserts demo materials and machines. Later deploys push schema changes that do not drop data, and the seed only inserts rows that are missing.

Local `npm run build` does not touch a database. Vercel runs `npm run vercel-build` (`vercel.json`).

## Checklist

1. Create a Postgres database.
   - Neon: new project, copy the **non-pooling** connection string.
   - Vercel: Storage → Neon-backed Postgres, connected to this project. Copy `POSTGRES_URL_NON_POOLING` (direct) and, if you use the pooler at runtime, `POSTGRES_PRISMA_URL`.
2. Import the GitHub repo into Vercel. Framework preset: Next.js. Root directory: the repo root. Do not override the build command; `vercel.json` already runs `npm run vercel-build`.
3. Set the env vars in the table for Production (and Preview, if you want preview deploys to use the same database or a separate one).
4. Deploy. The build log should include `prisma db push` and `seed: created … materials and … machines`.
5. Open the production URL and run the smoke test at the bottom.

## Env vars

Generate the two secrets on your machine:

```bash
openssl rand -base64 24
```

Run it twice. One value is `STAFF_PASSWORD`, the other is `LAYERLINE_WEBHOOK_SECRET`. Do not commit them.

| Variable | Set to |
| --- | --- |
| `DATABASE_URL` | Postgres URL. Use the non-pooling Neon string when one URL serves both the build and the app. Append `?sslmode=require&connection_limit=1` if those params are not already present. |
| `DIRECT_URL` | Optional. Direct (non-pooling) URL when `DATABASE_URL` is a pooled Neon / Vercel string. The build runs `prisma db push` and the seed against this URL. `POSTGRES_URL_NON_POOLING` is accepted as an alias. |
| `STAFF_PASSWORD` | Output of `openssl rand -base64 24`. This is the shared shop-floor password. |
| `LAYERLINE_WEBHOOK_SECRET` | A second `openssl rand -base64 24`. Inbound callbacks send it as `X-Layerline-Webhook-Secret`. Outbound `job.*` posts sign the raw JSON body as `X-Layerline-Signature` and do not send the secret. |
| `APP_BASE_URL` | Public origin, no trailing slash, for example `https://layerline.vercel.app`. Webhook `callback.url` is built from this. If it is unset, the app falls back to `https://$VERCEL_PROJECT_PRODUCTION_URL`, then `https://$VERCEL_URL`. Set it explicitly so callbacks stay on the production host. |
| `PRINTER_BRIDGE_MODE` | `simulated`. Vercel cannot reach a slicer binary. Start print still moves a queued job to printing. |
| `LAYERLINE_DISABLE_OPENSCAD` | `1`. OpenSCAD is not on the Vercel image. Design and quote use the JS mesh and SVG plate builders instead. |
| `SEED_ON_BUILD` | Leave unset or set `1`. The build inserts demo materials and machines that are not already there. Set `0` to skip the seed entirely. Either way, seed never updates or deletes existing rows and never touches jobs. |
| `DESIGN_WEBHOOK_URL` | Leave empty until a Grok Bot routine exists. Empty runs the in-process design fallback, which is what produces the quote on Vercel. |
| `SCHEDULE_WEBHOOK_URL` | Leave empty for the same reason. Empty runs the in-process scheduler. |
| `XAI_API_KEY` | Optional. Direct xAI key used when the AI Gateway is not available. `GROK_API_KEY` is an alias. Empty falls back to the built-in designer, which covers logos, signs, keychains, stands, figurines, and the demo prompts. |
| `XAI_MODEL` | Optional. Model for the direct xAI call. Defaults to `grok-3-latest`. |
| `AI_GATEWAY_API_KEY` | Optional off Vercel. On Vercel, the AI SDK uses OIDC (`VERCEL_OIDC_TOKEN`, injected automatically) and no extra key is required. Set this for local Gateway calls. |
| `LAYERLINE_MODEL` | Optional. AI Gateway model id, default `google/gemini-3.5-flash`. Use an id from `https://ai-gateway.vercel.sh/v1/models`. |
| `LAYERLINE_DISABLE_GATEWAY` | Optional. Set to `1` to skip the AI Gateway and use `XAI_API_KEY` or the built-in designer. |

`SLICER_BIN`, `SLICER_PROFILE`, and `PRUSALINK_STORAGE` are optional and unused while the bridge is simulated.

Apply the same values to Production and, if previews share the database, to Preview. A preview that points at production will share jobs and machines with production.

## What the build does

`npm run vercel-build`:

1. Refuses to run unless `DATABASE_URL` is `postgres://` or `postgresql://`.
2. Generates the Prisma client with `provider = "postgresql"` from a temporary copy of `prisma/schema.prisma`. The committed schema stays `sqlite` for local dev and tests. No model changes.
3. `prisma db push` against the direct URL. This creates missing tables and adds missing columns. It does **not** pass `--accept-data-loss` or `--force-reset`, so a push that would drop data fails the deploy instead of wiping the shop.
4. `tsx prisma/seed.ts` unless `SEED_ON_BUILD=0`. The seed inserts the four materials and the demo machines (two online FDM, one offline FDM, two online resin, two online laser) only when that id or machine name is absent.
5. `next build`.

Redeploying is safe. Tables stay. A machine you set offline stays offline. Jobs stay. A second seed logs `created 0 materials and 0 machines`.

## Design and quote without OpenSCAD

`LAYERLINE_DISABLE_OPENSCAD=1` makes `lib/design/openscad.ts` return immediately. `lib/design/pipeline.ts` then stores the pure-JS STL (or the SVG plate for laser) and prices it from the materials table.

Prompts that are not a known functional part or a flat plate become a scene: a small geometry program (primitives, extruded shapes, raised or engraved text, keyhole and ring holes) compiled in JS. On Vercel the shop asks the AI Gateway (OIDC, no extra key) to write that program. If the gateway is unavailable it uses `XAI_API_KEY` when set, then the built-in designer. The built-in designer is what runs when no model is configured, including logos, shelf emblems, keychains, stands, and figurines. Trademarked team marks are original stand-ins, and the chat reply says so.

The demo prompts still resolve when `XAI_API_KEY` is empty:

- `GoPro mount for a 32mm bike handlebar` → FDM, about 9.4 g, quote $20.14
- `walnut-look nameplate for Ross Fab Club` → laser SVG

Leave `DESIGN_WEBHOOK_URL` empty so that work happens inside the request. The function does not need a local disk.

## Smoke test

After the deployment is Ready:

1. Open `APP_BASE_URL`. Submit `GoPro mount for a 32mm bike handlebar`. You should get an FDM quote (about $20.14) and a 3D preview without a design error.
2. Add it to the cart and check out. The confirm screen says no card was charged. The job moves to queued on an FDM machine.
3. Open `/staff`, sign in with `STAFF_PASSWORD`. The queue shows the job under FDM.
4. Start print. Status becomes printing. The event says the start was simulated.
5. Mark failed with a short reason. Status returns to queued, on the other online FDM machine when both fit, and the timeline says it was requeued.
6. Start print again, then Mark done. Status becomes ready for pickup.
7. Open the customer Jobs page in the original browser. The in-app notice says the part is ready for pickup.
8. Optional second prompt: `walnut-look nameplate for Ross Fab Club` quotes as laser and can be accepted the same way.

If step 1 fails with a database error, the build did not receive `DATABASE_URL`, or the URL is pooled and `db push` was skipped. Check the deployment build log for `prisma db push` and the seed line, then redeploy.
