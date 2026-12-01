import { prisma } from "@/lib/db";
import { MachineManager } from "@/components/staff/machines";

export default async function MachinesPage() {
  const machines = await prisma.machine.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] });
  return (
    <MachineManager
      machines={machines.map((machine) => ({
        id: machine.id,
        name: machine.name,
        type: machine.type,
        status: machine.status,
        bed: `${machine.bedXmm} × ${machine.bedYmm} × ${machine.bedZmm} mm`,
        bridge: machine.printerApiUrl ? `${machine.printerKind ?? "printer"} configured` : "No printer API",
      }))}
    />
  );
}
