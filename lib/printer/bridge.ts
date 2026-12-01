export type BridgeResult = { mode: "simulated" | "live"; detail: string };

export async function startPrinter(machine: {
  name: string;
  printerApiUrl: string | null;
  printerApiKey: string | null;
  printerKind: string | null;
}): Promise<BridgeResult> {
  const mode = process.env.PRINTER_BRIDGE_MODE === "live" ? "live" : "simulated";
  if (mode === "simulated" || !machine.printerApiUrl) {
    return {
      mode: "simulated",
      detail: machine.printerApiUrl
        ? `Simulated start on ${machine.name}. Set PRINTER_BRIDGE_MODE=live to call the printer.`
        : `Simulated start on ${machine.name}. No printer API is configured on this machine.`,
    };
  }

  const url = machine.printerApiUrl.replace(/\/$/, "");
  const key = machine.printerApiKey ?? "";
  const kind = machine.printerKind ?? "octoprint";
  let endpoint = `${url}/api/job`;
  let init: RequestInit = {
    method: "POST",
    headers: { "content-type": "application/json", "X-Api-Key": key },
    body: JSON.stringify({ command: "start" }),
  };
  if (kind === "moonraker") {
    endpoint = `${url}/printer/print/start`;
    init = { method: "POST", headers: { "X-Api-Key": key } };
  } else if (kind === "prusalink") {
    endpoint = `${url}/api/v1/job`;
  }

  const response = await fetch(endpoint, { ...init, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`${kind} returned HTTP ${response.status}${text ? `: ${text.slice(0, 180)}` : ""}`);
  }
  return { mode: "live", detail: `Start command sent to ${machine.name} via ${kind}. No G-code was uploaded.` };
}
