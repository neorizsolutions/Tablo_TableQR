import { Receipt, ChefHat, LayoutGrid, Package, BarChart3 } from "lucide-react";
export type ProductMode = "pos" | "kitchen" | "tables" | "inventory" | "reports";
export const productTabs: {
  id: ProductMode;
  name: string;
  icon: typeof Receipt;
  title: string;
  description: string;
  benefits: string[];
  href: string;
  action: string;
}[] = [
  {
    id: "pos",
    name: "POS & billing",
    icon: Receipt,
    title: "From first order to final bill.",
    description: "Give the counter and floor a connected way to take orders and settle service.",
    benefits: [
      "Staff and waiter ordering",
      "Dining groups and split bills",
      "Cash, UPI and card payment records",
    ],
    href: "/features/billing",
    action: "Try adding an item to the sample bill.",
  },
  {
    id: "kitchen",
    name: "Kitchen",
    icon: ChefHat,
    title: "A clear queue for every service.",
    description: "Help your preparation team follow incoming tickets and keep the floor informed.",
    benefits: [
      "Incoming tickets with table details",
      "Preparation status updates",
      "Connected kitchen and floor workflows",
    ],
    href: "/features/kitchen",
    action: "Mark a sample ticket ready to see the queue change.",
  },
  {
    id: "tables",
    name: "Tables",
    icon: LayoutGrid,
    title: "Know what is happening on the floor.",
    description: "Keep tables, staff orders and dining groups connected as service moves.",
    benefits: [
      "Table and dining group management",
      "Staff ordering at the table",
      "Table transfers and shared bills",
    ],
    href: "/features/billing",
    action: "Select a table to explore its sample service details.",
  },
  {
    id: "inventory",
    name: "Inventory",
    icon: Package,
    title: "Know what goes into every plate.",
    description: "Connect ingredient quantities, recipe costs and stocktakes on eligible plans.",
    benefits: [
      "Ingredients and recipe costing",
      "Stock deductions on bill settlement",
      "Stocktakes and variance reconciliation",
    ],
    href: "/features/inventory",
    action: "Filter the sample stock list to show low-stock ingredients.",
  },
  {
    id: "reports",
    name: "Reports",
    icon: BarChart3,
    title: "A clearer picture at the end of the day.",
    description: "Review sales and payment records to plan the next service with your team.",
    benefits: [
      "Daily sales and item reports",
      "Payment collection breakdowns",
      "Advanced reports on eligible plans",
    ],
    href: "/features/reports",
    action: "Switch reporting periods to explore the sample chart.",
  },
];
export const workflowSteps: {
  id: string;
  name: string;
  title: string;
  description: string;
  output: string;
  mode: ProductMode;
}[] = [
  {
    id: "order",
    name: "Take order",
    title: "Start with a clear order.",
    description:
      "Staff take an order at the table, or guests choose to order through a table QR. The item selections stay attached to the service.",
    output: "Table 05 / 2 guests / order recorded",
    mode: "pos",
  },
  {
    id: "prepare",
    name: "Prepare",
    title: "Give the kitchen the details.",
    description:
      "The preparation team follows incoming tickets, with the table, item selections and notes together in the queue.",
    output: "Ticket 024 / preparation in progress",
    mode: "kitchen",
  },
  {
    id: "serve",
    name: "Serve",
    title: "Keep the floor informed.",
    description:
      "Follow preparation status and help your team coordinate when dishes are ready to serve.",
    output: "Table 05 / dishes ready for service",
    mode: "tables",
  },
  {
    id: "settle",
    name: "Settle",
    title: "Bring service to a tidy close.",
    description:
      "Review the bill, split it when needed, and record cash, UPI or card payments before closing the table.",
    output: "Bill reviewed / payment recorded",
    mode: "pos",
  },
  {
    id: "review",
    name: "Review",
    title: "Plan the next service.",
    description:
      "Review sales and payment reports. On eligible plans, reconcile stock and review recipe costs alongside your daily operations.",
    output: "Collections reviewed / stock reconciled",
    mode: "reports",
  },
];
