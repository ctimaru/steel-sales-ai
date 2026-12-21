/** Illustrative assumptions, in EUR excluding VAT. They are not actual costs or commitments. */
export const plan2027Scenarios = [
  {
    id: "lean",
    monthly: [50, 500, 100, 200],
    oneOff: 2000,
    contingencyPercent: 10,
  },
  {
    id: "accelerated",
    monthly: [150, 2000, 400, 250],
    oneOff: 4000,
    contingencyPercent: 10,
  },
] as const;

export function calculatePlan2027(monthly: readonly number[], oneOff: number, contingencyPercent: number) {
  const monthlyTotal = monthly.reduce((sum, value) => sum + value, 0);
  const annualOperating = monthlyTotal * 12;
  const subtotal = annualOperating + oneOff;
  const contingency = Math.round(subtotal * contingencyPercent / 100);
  return { monthlyTotal, annualOperating, oneOff, subtotal, contingency, total: subtotal + contingency };
}
