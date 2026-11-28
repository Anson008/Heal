export const COMMUNITY_POPULATION = 1000;

export function unformatCost(input: string): string {
  return /^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(input)
    ? input.replaceAll(",", "")
    : input;
}

export function formatCost(input: string): string {
  const unformatted = unformatCost(input);
  if (!/^\d+(?:\.\d*)?$/.test(unformatted)) return input;
  const [whole, fraction] = unformatted.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

export function parseCost(input: string): number | null {
  if (!input.trim()) return null;
  const cost = Number(unformatCost(input));
  return Number.isFinite(cost) && cost >= 0 ? cost : null;
}

export function calculateImpact(before: number, after: number, cost: number | null) {
  const change = after - before;
  const fewerResidents = change === 0 ? 0 : -change / 100 * COMMUNITY_POPULATION;
  const savings = cost === null ? null : cost === 0 ? 0 : fewerResidents * cost;
  return { change, fewerResidents, savings: savings !== null && Number.isFinite(savings) ? savings : null };
}

export function calculateBurden(prevalence: number, cost: number | null) {
  const affectedResidents = prevalence / 100 * COMMUNITY_POPULATION;
  const annualCost = cost === null ? null : affectedResidents * cost;
  return { affectedResidents, annualCost: annualCost !== null && Number.isFinite(annualCost) ? annualCost : null };
}

export function totalBurden(rows: ReturnType<typeof calculateBurden>[]) {
  const affectedResidents = rows.reduce((total, row) => total + row.affectedResidents, 0);
  const annualCost = rows.reduce<number | null>(
    (total, row) => total === null || row.annualCost === null ? null : total + row.annualCost,
    0,
  );
  return { affectedResidents, annualCost: annualCost !== null && Number.isFinite(annualCost) ? annualCost : null };
}

export function totalImpact(rows: ReturnType<typeof calculateImpact>[]) {
  const fewerResidents = rows.reduce((total, row) => total + row.fewerResidents, 0);
  const savings = rows.reduce<number | null>(
    (total, row) => total === null || row.savings === null ? null : total + row.savings,
    0,
  );
  return { fewerResidents, savings: savings !== null && Number.isFinite(savings) ? savings : null };
}

export function tenYearSavings(annual: number | null): number | null {
  if (annual === null) return null;
  const total = annual * 10;
  return Number.isFinite(total) ? total : null;
}

export function savingsBarPercent(savings: number, maxMagnitude: number): number {
  return maxMagnitude === 0 ? 0 : (Math.abs(savings) / maxMagnitude) * 100;
}

export function changeDirection(change: number): "down" | "up" | "flat" {
  return change < 0 ? "down" : change > 0 ? "up" : "flat";
}
