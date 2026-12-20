export type RestaurantImageName =
  "overview" | "billing" | "kitchen" | "inventory" | "reports" | "staff" | "tables" | "menu";
export const featureImages: Record<string, { name: RestaurantImageName; alt: string }> = {
  "qr-ordering": {
    name: "menu",
    alt: "Tablo menu management with categories, item availability and table QR controls",
  },
  billing: {
    name: "billing",
    alt: "Tablo billing module showing bill items and payment collection",
  },
  kitchen: {
    name: "kitchen",
    alt: "Tablo kitchen queue with order tickets and preparation statuses",
  },
  inventory: {
    name: "inventory",
    alt: "Tablo ingredient inventory with stock quantities, costs and thresholds",
  },
  reports: {
    name: "reports",
    alt: "Tablo payment reports with collection totals, payment methods and receipts",
  },
  staff: {
    name: "staff",
    alt: "Tablo staff management with employee roles, account status and menu permissions",
  },
};
export const solutionImages: Record<string, { name: RestaurantImageName; alt: string }> = {
  cafes: featureImages.billing,
  restaurants: {
    name: "tables",
    alt: "Tablo table workspace showing occupied and available tables for staff ordering",
  },
  "cloud-kitchens": featureImages.kitchen,
  "restaurant-chains": featureImages.inventory,
};
