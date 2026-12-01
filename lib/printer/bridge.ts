import { sliceWithCli } from "./slice";

export type BridgeResult = { mode: "simulated" | "live"; detail: string };

export type PrinterTarget = {
  name: string;
  printerApiUrl: string | null;
  printerApiKey: string | null;
  printerKind: string | null;
};

export type PrintFile = {
  process: string | null;
  stl: Buffer | null;
  filename: string;
  bed?: { x: number; y: number; z: number };
};

export type BridgeDeps = {
  fetchImpl?: typeof fetch;
  sliceStl?: (stl: Buffer, filename: string, bed?: { x: number; y: number; z: number }) => Promise<{ gcode: Buffer; slicer: string }>;
};

const KINDS = new Set(["moonraker", "octoprint", "prusalink"]);

export async function startPrinter(machine: PrinterTarget, file?: PrintFile, deps?: BridgeDeps): Promise<BridgeResult> {
  const mode = process.env.PRINTER_BRIDGE_MODE === "live" ? "live" : "simulated";
  if (mode === "simulated") {
    return {
      mode: "simulated",
      detail: machine.printerApiUrl
        ? `Simulated start on ${machine.name}. Set PRINTER_BRIDGE_MODE=live to slice and call the printer.`
        : `Simulated start on ${machine.name}. No printer API is configured on this machine.`,
    };
  }

  if (!machine.printerApiUrl || !machine.printerApiKey) {
    throw new Error(`Live bridge: ${machine.name} needs both a printer API URL and key.`);
  }
  const kind = (machine.printerKind ?? "").toLowerCase();
  if (kind === "bambu") throw new Error("Bambu printers are not supported.");
  if (!KINDS.has(kind)) {
    throw new Error(`Live bridge: set ${machine.name} printer_kind to moonraker, octoprint, or prusalink.`);
  }
  if (file?.process !== "fdm") {
    throw new Error("The live bridge slices FDM toolpaths. Resin and laser jobs start in simulated mode, or run the machine by hand.");
  }
  if (!file.stl || file.stl.length < 80) {
    throw new Error("Live bridge needs an STL. OpenSCAD did not produce one and none is stored on the job.");
  }

  const slice = deps?.sliceStl ?? sliceWithCli;
  const sliced = await slice(file.stl, file.filename, file.bed);
  const gcodeName = `${safeStem(file.filename)}.gcode`;
  const fetchImpl = deps?.fetchImpl ?? fetch;
  const url = machine.printerApiUrl.replace(/\/$/, "");
  await dispatchGcode(kind, url, machine.printerApiKey, gcodeName, sliced.gcode, fetchImpl);
  return {
    mode: "live",
    detail: `Sliced with ${sliced.slicer} and started on ${machine.name} via ${kind}.`,
  };
}

async function dispatchGcode(
  kind: string,
  url: string,
  key: string,
  filename: string,
  gcode: Buffer,
  fetchImpl: typeof fetch,
): Promise<void> {
  if (kind === "moonraker") {
    const form = new FormData();
    form.set("root", "gcodes");
    form.set("file", new Blob([new Uint8Array(gcode)], { type: "text/plain" }), filename);
    await callPrinter(fetchImpl, `${url}/server/files/upload`, {
      method: "POST",
      headers: { "X-Api-Key": key },
      body: form,
    });
    await callPrinter(fetchImpl, `${url}/printer/print/start`, {
      method: "POST",
      headers: { "X-Api-Key": key, "content-type": "application/json" },
      body: JSON.stringify({ filename }),
    });
    return;
  }

  if (kind === "octoprint") {
    const form = new FormData();
    form.set("print", "true");
    form.set("file", new Blob([new Uint8Array(gcode)], { type: "text/plain" }), filename);
    await callPrinter(fetchImpl, `${url}/api/files/local`, {
      method: "POST",
      headers: { "X-Api-Key": key },
      body: form,
    });
    return;
  }

  const storage = (process.env.PRUSALINK_STORAGE || "local").replace(/[^a-z0-9_-]/gi, "") || "local";
  await callPrinter(fetchImpl, `${url}/api/v1/files/${storage}/${encodeURIComponent(filename)}`, {
    method: "PUT",
    headers: {
      "X-Api-Key": key,
      "content-type": "text/x.gcode",
      "Overwrite": "1",
      "Print-After-Upload": "0",
    },
    body: new Uint8Array(gcode),
  });
  await callPrinter(fetchImpl, `${url}/api/v1/job`, {
    method: "POST",
    headers: { "X-Api-Key": key, "content-type": "application/json" },
    body: JSON.stringify({ command: "start" }),
  });
}

async function callPrinter(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "network error";
    throw new Error(`Printer request to ${safeUrl(url)} failed: ${message}`);
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`${pathOf(url)} returned HTTP ${response.status}${text ? `: ${text.slice(0, 180)}` : ""}`);
  }
  return response;
}

function safeStem(name: string): string {
  const cleaned = name.toLowerCase().replace(/\.stl$/i, "").replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || "part";
}

function safeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.username = "";
    parsed.password = "";
    return parsed.toString();
  } catch {
    return url.replace(/\/\/[^@/]+@/, "//");
  }
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}
