import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const materials = [
  {
    id: "pla",
    process: "fdm",
    name: "PLA",
    unit: "g",
    ratePerUnit: 0.025,
    machineRatePerHour: 10,
    handlingFee: 2,
    markup: 2,
    minimumOrder: 15,
    density: 1.24,
    assumption: null,
    isDefault: true,
  },
  {
    id: "resin-basic",
    process: "resin",
    name: "Standard resin",
    unit: "ml",
    ratePerUnit: 0.05,
    machineRatePerHour: 8,
    handlingFee: 4,
    markup: 2,
    minimumOrder: 20,
    density: 1.1,
    assumption: "Placeholder rate — confirm resin pricing before production.",
    isDefault: true,
  },
  {
    id: "birch",
    process: "laser",
    name: "Birch plywood",
    unit: "cm2",
    ratePerUnit: 0.01,
    machineRatePerHour: 30,
    handlingFee: 2,
    markup: 2,
    minimumOrder: 12,
    density: null,
    assumption: "Placeholder sheet rate — walnut-look birch is stained, not a different price.",
    isDefault: true,
  },
  {
    id: "acrylic",
    process: "laser",
    name: "Cast acrylic",
    unit: "cm2",
    ratePerUnit: 0.03,
    machineRatePerHour: 30,
    handlingFee: 2,
    markup: 2,
    minimumOrder: 12,
    density: null,
    assumption: "Placeholder sheet rate — confirm acrylic pricing before production.",
    isDefault: false,
  },
];

const machines = [
  { name: "Prusa MK4", type: "fdm", bedXmm: 250, bedYmm: 210, bedZmm: 220, status: "online", printerKind: "prusalink" },
  { name: "Voron 2.4", type: "fdm", bedXmm: 350, bedYmm: 350, bedZmm: 340, status: "online", printerKind: "moonraker" },
  { name: "Ender-3 V2", type: "fdm", bedXmm: 220, bedYmm: 220, bedZmm: 250, status: "offline", printerKind: "octoprint" },
  { name: "Elegoo Saturn 4", type: "resin", bedXmm: 218.88, bedYmm: 122.88, bedZmm: 220, status: "online", printerKind: null },
  { name: "Photon Mono", type: "resin", bedXmm: 130, bedYmm: 80, bedZmm: 165, status: "offline", printerKind: null },
  { name: "xTool P2", type: "laser", bedXmm: 600, bedYmm: 305, bedZmm: 12, status: "online", printerKind: null },
  { name: "Diode laser", type: "laser", bedXmm: 400, bedYmm: 400, bedZmm: 6, status: "offline", printerKind: null },
];

async function main() {
  for (const material of materials) {
    await prisma.material.upsert({ where: { id: material.id }, update: material, create: material });
  }
  for (const machine of machines) {
    const existing = await prisma.machine.findFirst({ where: { name: machine.name } });
    if (existing) {
      await prisma.machine.update({ where: { id: existing.id }, data: machine });
    } else {
      await prisma.machine.create({ data: machine });
    }
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
