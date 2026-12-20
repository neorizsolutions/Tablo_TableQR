export type Pricing = {
  mode: "Legacy" | "None" | "Exclusive" | "Inclusive";
  rate: number;
  itemNames?: Record<string, string> | null;
  itemRates?: Record<string, number> | null;
};

export function canSelectPricing(profile: Pricing, mode: string) {
  return (
    mode === "Inclusive" || mode === "Exclusive" || !Object.keys(profile.itemRates ?? {}).length
  );
}

export type BillingProfile = Pricing & {
  legalName?: string | null;
  registeredAddress?: string | null;
  registeredState?: string | null;
  fssaiNumber?: string | null;
  businessRegistration?: string | null;
  showContact?: boolean;
  paymentMethods?: string[] | null;
  taxDisplay?: "Combined" | "IntraState" | "InterState";
  billPrefix: string;
  receiptFooter: string | null;
};

// Work in paise and hundredths of a percent to match the server at rounding boundaries.
export function foodQuote(
  amount: number,
  pricing: Pricing,
  channel: "dineIn" | "parcel" | "storefront",
) {
  const cents = Math.round(amount * 100);
  const rate = pricing.mode === "None" ? 0 : Math.round(pricing.rate * 100);
  const inclusive = pricing.mode === "Inclusive";
  const legacy = pricing.mode === "Legacy";
  const unit = legacy && channel === "dineIn" ? 100 : 1;
  const numerator = cents * rate;
  const divisor = (10000 + (inclusive ? rate : 0)) * unit;
  const whole = Math.floor(numerator / divisor);
  const remainder = (numerator % divisor) * 2;
  const tieUp = !(legacy && channel === "storefront") || whole % 2 === 1;
  const tax = unit * (whole + Number(remainder > divisor || (remainder === divisor && tieUp)));
  const net = inclusive ? cents - tax : cents;
  return { net: net / 100, tax: tax / 100, total: (net + tax) / 100 };
}

export function menuQuote(
  lines: { id: string; amount: number }[],
  pricing: Pricing,
  channel: Parameters<typeof foodQuote>[2],
) {
  const groups = new Map<number, number>();
  for (const line of lines) {
    const rate = pricing.itemRates?.[line.id] ?? pricing.rate;
    groups.set(rate, (groups.get(rate) ?? 0) + Math.round(line.amount * 100));
  }
  let net = 0;
  let tax = 0;
  for (const [rate, cents] of groups) {
    const quote = foodQuote(cents / 100, { ...pricing, rate }, channel);
    net += Math.round(quote.net * 100);
    tax += Math.round(quote.tax * 100);
  }
  return { net: net / 100, tax: tax / 100, total: (net + tax) / 100 };
}

export function taxParts(tax: number, display: BillingProfile["taxDisplay"]) {
  if (display === "InterState") return [["IGST", tax]] as const;
  if (display === "IntraState") {
    const paise = Math.round(tax * 100);
    return [
      ["CGST", Math.ceil(paise / 2) / 100],
      ["SGST", Math.floor(paise / 2) / 100],
    ] as const;
  }
  return [["GST", tax]] as const;
}
