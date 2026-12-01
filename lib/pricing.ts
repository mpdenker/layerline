import { cents, type QuoteLine } from "./format";

export type MaterialRates = {
  id: string;
  name: string;
  unit: string;
  ratePerUnit: number;
  machineRatePerHour: number;
  handlingFee: number;
  markup: number;
  minimumOrder: number;
  density: number | null;
  assumption: string | null;
};

export type PriceInput = {
  quantity: number;
  minutes: number;
  quantityLabel: string;
};

export type PriceResult = {
  materialCost: number;
  machineCost: number;
  handlingCost: number;
  cost: number;
  markup: number;
  minimumOrder: number;
  quoteAmount: number;
  minimumApplied: boolean;
  lines: QuoteLine[];
  assumptions: string[];
};

/**
 * Round material, machine, and handling to cents, then cost, then markup.
 * 9.4 g PLA at the seeded rates for 47 min is $20.14.
 */
export function priceJob(material: MaterialRates, usage: PriceInput): PriceResult {
  const materialCost = cents(usage.quantity * material.ratePerUnit);
  const machineCost = cents((usage.minutes / 60) * material.machineRatePerHour);
  const handlingCost = cents(material.handlingFee);
  const cost = cents(materialCost + machineCost + handlingCost);
  const marked = cents(cost * material.markup);
  const minimumApplied = marked + 1e-9 < material.minimumOrder;
  const quoteAmount = minimumApplied ? cents(material.minimumOrder) : marked;
  const unit = material.unit === "cm2" ? "cm²" : material.unit;

  const lines: QuoteLine[] = [
    {
      label: material.name,
      detail: `${usage.quantityLabel} × ${moneyRate(material.ratePerUnit)}/${unit}`,
      amount: materialCost,
    },
    {
      label: "Machine time",
      detail: `${usage.minutes} min × ${moneyRate(material.machineRatePerHour)}/h`,
      amount: machineCost,
    },
    {
      label: "Handling",
      detail: "Per-job handling",
      amount: handlingCost,
    },
    {
      label: "Cost",
      detail: "Material + machine + handling",
      amount: cost,
    },
    {
      label: "Markup",
      detail: `${material.markup.toFixed(1)}× cost`,
      amount: marked,
    },
    {
      label: "Quote",
      detail: minimumApplied
        ? `Raised to the ${moneyRate(material.minimumOrder)} minimum`
        : `Above the ${moneyRate(material.minimumOrder)} minimum`,
      amount: quoteAmount,
    },
  ];

  const assumptions = [
    `${material.name} is priced at ${moneyRate(material.ratePerUnit)}/${unit} from the materials table.`,
    `Machine time is priced at ${moneyRate(material.machineRatePerHour)}/h.`,
    `Handling is a flat ${moneyRate(material.handlingFee)}.`,
    `Markup is ${material.markup.toFixed(1)}×. Shop minimum is ${moneyRate(material.minimumOrder)}.`,
  ];
  if (material.assumption) assumptions.push(material.assumption);

  return {
    materialCost,
    machineCost,
    handlingCost,
    cost,
    markup: material.markup,
    minimumOrder: material.minimumOrder,
    quoteAmount,
    minimumApplied,
    lines,
    assumptions,
  };
}

function moneyRate(n: number): string {
  if (n >= 1) return `$${n.toFixed(2)}`;
  const [whole, frac = ""] = n.toFixed(3).replace(/0+$/, "").split(".");
  if (frac.length <= 2) return `$${whole}.${frac.padEnd(2, "0")}`;
  return `$${whole}.${frac}`;
}
