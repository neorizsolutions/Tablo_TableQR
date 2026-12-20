export interface PublicPricingPlan {
  id: string;
  name: string;
  badge: string;
  highlight: boolean;
  annualPriceInr: number;
  description: string;
  maxOutlets: number;
  maxTables: number;
  maxKitchenStations: number;
  capabilities: string[];
  features: string[];
}

const basic = [
  "qr_ordering",
  "kitchen_display",
  "standard_billing",
  "basic_reports",
  "menu_management",
  "tables_qr",
];
const plus = [
  ...basic,
  "staff_ordering",
  "dining_groups",
  "split_billing",
  "mixed_payments",
  "table_transfers",
  "advanced_payment_reports",
  "thermal_printing",
  "parcel_counter",
  "hold_fire_courses",
  "item_modifiers",
  "free_refills",
  "waste_cancellation",
  "scheduled_pickup",
  "hybrid_dinein_parcel",
  "carside_ordering",
  "dynamic_upi_qr",
];
const premium = [
  ...plus,
  "multiple_stations",
  "inventory_core",
  "recipes_costing",
  "stocktakes",
  "purchasing",
  "lots_expiry",
  "preparations",
  "outlet_transfers",
  "stock_profit_reports",
  "auto_availability",
];

// Annual offers for new purchases; existing subscription records are unchanged. The API
// supplies current prices, limits and entitlements when the backend is available.
export const publicPricingPlans: PublicPricingPlan[] = [
  {
    id: "basic",
    name: "Basic",
    badge: "The essentials",
    highlight: false,
    annualPriceInr: 2999,
    description: "QR menus, everyday billing and a connected kitchen.",
    maxOutlets: 1,
    maxTables: 15,
    maxKitchenStations: 1,
    capabilities: basic,
    features: [
      "QR menu & customer ordering",
      "Menu and table management",
      "Kitchen display",
      "Single-method billing",
      "Basic sales reports",
    ],
  },
  {
    id: "plus",
    name: "Plus",
    badge: "For a busy floor",
    highlight: true,
    annualPriceInr: 4999,
    description: "Connect your staff, tables and payment workflows.",
    maxOutlets: 1,
    maxTables: 40,
    maxKitchenStations: 2,
    capabilities: plus,
    features: [
      "Everything in Basic",
      "Staff order taking & dining groups",
      "Split bills & mixed payments",
      "Table transfers",
      "Advanced payment reports",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    badge: "The full operation",
    highlight: false,
    annualPriceInr: 7999,
    description: "Add recipe costing, purchasing and stock control.",
    maxOutlets: 1,
    maxTables: 100,
    maxKitchenStations: 5,
    capabilities: premium,
    features: [
      "Everything in Plus",
      "Ingredient inventory & recipe costing",
      "Purchasing, suppliers & receiving",
      "Stocktakes, batches & expiry",
      "Outlet transfers & profit reports",
    ],
  },
];

export interface PricingFeatureGroup {
  title: string;
  rows: readonly (readonly [string, string])[];
}

export const pricingFeatureGroups: readonly PricingFeatureGroup[] = [
  {
    title: "POS & everyday service",
    rows: [
      ["QR menu & customer ordering", "qr_ordering"],
      ["Menu management", "menu_management"],
      ["Tables & QR codes", "tables_qr"],
      ["Standard billing", "standard_billing"],
      ["Kitchen display", "kitchen_display"],
      ["Basic sales reports", "basic_reports"],
    ],
  },
  {
    title: "Floor, kitchen & payments",
    rows: [
      ["Staff order taking", "staff_ordering"],
      ["Dining groups", "dining_groups"],
      ["Split bills", "split_billing"],
      ["Mixed payments", "mixed_payments"],
      ["Table transfers", "table_transfers"],
      ["Advanced payment reports", "advanced_payment_reports"],
      ["Thermal print-agent support", "thermal_printing"],
      ["Parcel counter", "parcel_counter"],
      ["Hold / fire courses", "hold_fire_courses"],
      ["Item modifiers", "item_modifiers"],
      ["Free refills", "free_refills"],
      ["Cooked / wasted cancellation", "waste_cancellation"],
      ["Scheduled pickup", "scheduled_pickup"],
      ["Dine-in & takeaway on one order", "hybrid_dinein_parcel"],
      ["Car-side ordering", "carside_ordering"],
      ["Dynamic UPI QR", "dynamic_upi_qr"],
    ],
  },
  {
    title: "Inventory & purchasing",
    rows: [
      ["Multiple kitchen stations", "multiple_stations"],
      ["Ingredient inventory", "inventory_core"],
      ["Recipe costing", "recipes_costing"],
      ["Stocktakes", "stocktakes"],
      ["Purchasing & suppliers", "purchasing"],
      ["Stock lots & expiry", "lots_expiry"],
      ["Batch preparations", "preparations"],
      ["Outlet transfers", "outlet_transfers"],
      ["Stock valuation & profit reports", "stock_profit_reports"],
      ["Stock-based availability", "auto_availability"],
    ],
  },
] as const;

export function normaliseWebsitePlans(value: unknown): PublicPricingPlan[] {
  if (!Array.isArray(value)) throw new Error("Invalid plan catalogue");
  return publicPricingPlans.flatMap((reference) => {
    const row = value.find((item) => item?.code === reference.id);
    if (!row) return [];
    if (
      !Number.isFinite(row.annualPriceInr) ||
      row.annualPriceInr < 0 ||
      !Array.isArray(row.features) ||
      row.features.some((feature: unknown) => typeof feature !== "string") ||
      ![row.maxOutlets, row.maxTables, row.maxKitchenStations].every(
        (limit) => Number.isInteger(limit) && limit > 0,
      )
    )
      throw new Error("Invalid plan catalogue");
    return [
      {
        ...reference,
        annualPriceInr: row.annualPriceInr,
        maxOutlets: row.maxOutlets,
        maxTables: row.maxTables,
        maxKitchenStations: row.maxKitchenStations,
        capabilities: row.features,
      },
    ];
  });
}
