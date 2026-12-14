import { QrCode, Receipt, ChefHat, Package, BarChart3, Users } from "lucide-react";

const featureCatalog = [
  {
    slug: "qr-ordering",
    icon: QrCode,
    title: "A menu that moves with you",
    name: "QR ordering",
    description: "Let guests browse your menu and place orders from their own phone.",
    benefits: [
      "Update dishes and availability without reprinting menus.",
      "Give the kitchen clear item selections and customer notes.",
      "Offer English and Malayalam menus for your guests.",
    ],
    steps: [
      "Set up your menu and table QR codes",
      "Guests scan, browse and order",
      "Follow the order through preparation and service",
    ],
  },
  {
    slug: "billing",
    icon: Receipt,
    title: "Bring every bill together",
    name: "POS billing & tables",
    description: "Keep table service, shared bills and payment collection connected.",
    benefits: [
      "Take orders with your staff as well as customer QR codes.",
      "Manage dining groups, table transfers and split bills.",
      "Record cash, UPI and card payments in one workflow.",
    ],
    steps: [
      "Open a table and take the order",
      "Review the bill and split when needed",
      "Record payment and close the table",
    ],
  },
  {
    slug: "kitchen",
    icon: ChefHat,
    title: "Give every order a clear path",
    name: "Kitchen management",
    description: "Help your kitchen follow incoming orders and preparation queues.",
    benefits: [
      "See incoming tickets with table and item details.",
      "Follow preparation status during busy services.",
      "Keep the floor and kitchen working from connected orders.",
    ],
    steps: [
      "Receive an incoming order",
      "Prepare items from the kitchen queue",
      "Update the order as it is ready to serve",
    ],
  },
  {
    slug: "inventory",
    icon: Package,
    title: "Know what goes into every plate",
    name: "Inventory & recipes",
    description: "Connect ingredients, recipe costs and stock reconciliation.",
    benefits: [
      "Maintain ingredient quantities and recipe costs.",
      "Track stock deductions when bills are settled.",
      "Compare stocktakes and investigate variances.",
    ],
    steps: [
      "Add ingredients and recipes",
      "Track consumption through settled orders",
      "Reconcile stock at the end of service",
    ],
  },
  {
    slug: "reports",
    icon: BarChart3,
    title: "Finish the day with a clearer picture",
    name: "Reports & insights",
    description: "Review sales, popular items and payment collections from your restaurant data.",
    benefits: [
      "Review daily sales and item performance.",
      "Compare collections across payment methods.",
      "Access advanced reconciliation reports on eligible plans.",
    ],
    steps: [
      "Choose your reporting period",
      "Review orders and payment collections",
      "Use the results to plan your next service",
    ],
  },
  {
    slug: "staff",
    icon: Users,
    title: "A connected team, from floor to kitchen",
    name: "Staff workflows",
    description: "Give your team the tools and access they need for their role.",
    benefits: [
      "Let waiters take orders at the table.",
      "Control access with staff roles and permissions.",
      "Connect order taking, preparation and billing.",
    ],
    steps: [
      "Set up staff roles",
      "Assign access for each responsibility",
      "Run service through connected workflows",
    ],
  },
];
export const solutions = [
  {
    slug: "cafes",
    name: "Cafés",
    eyebrow: "For your next busy morning",
    description:
      "Keep your menu fresh and your counter moving, from the first coffee to the last slice.",
    needs: [
      "QR menus for changing specials",
      "A clear kitchen preparation queue",
      "Daily item and sales reports",
    ],
    plan: "Starter",
  },
  {
    slug: "restaurants",
    name: "Restaurants",
    eyebrow: "Made for the rhythm of service",
    description: "Connect guests, waiters, kitchens and cashiers throughout the dining experience.",
    needs: [
      "Waiter and guest ordering",
      "Dining groups and split bills",
      "Table transfers and mixed payments",
    ],
    plan: "Standard",
  },
  {
    slug: "cloud-kitchens",
    name: "Cloud kitchens",
    eyebrow: "Keep the focus on the food",
    description:
      "Bring preparation, recipe costing and ingredient tracking into your daily workflow.",
    needs: [
      "Kitchen preparation queues",
      "Ingredient and recipe costs",
      "Stocktakes and variance reconciliation",
    ],
    plan: "Business",
  },
  {
    slug: "restaurant-chains",
    name: "Restaurant chains",
    eyebrow: "Build consistency across outlets",
    description: "Support purchasing and stock movement as your restaurant business expands.",
    needs: [
      "Multi-outlet stock transfers",
      "Supplier and purchase management",
      "Stock valuation and gross profit reports",
    ],
    plan: "Premium",
  },
];
export const articles = [
  {
    slug: "launch-a-qr-menu",
    title: "Your first QR menu: a practical checklist",
    category: "Getting started",
    intro: "Make it easy for a guest to find a dish, understand it and place an order.",
    sections: [
      [
        "Start with the menu",
        "Group dishes into familiar categories. Use readable names, accurate prices and useful descriptions. Keep unavailable items up to date.",
      ],
      [
        "Make the QR easy to find",
        "Place a clear QR code on each table. Test it with several phones and check that the correct table is identified before accepting live orders.",
      ],
      [
        "Run a practice service",
        "Place an order, follow it through the kitchen and settle the bill. Show staff how to help guests who prefer waiter ordering.",
      ],
    ],
  },
  {
    slug: "prepare-for-busy-service",
    title: "Get your team ready for the dinner rush",
    category: "Service guide",
    intro: "A few checks before opening help your team work from the same information.",
    sections: [
      [
        "Before service",
        "Check table assignments, item availability and kitchen access. Confirm staff can reach the screens needed for their roles.",
      ],
      [
        "During service",
        "Review incoming tickets regularly and keep preparation status current. Agree who handles bill requests and table transfers.",
      ],
      [
        "After service",
        "Review outstanding orders and unsettled bills. Compare recorded cash, UPI and card collections before closing the shift.",
      ],
    ],
  },
  {
    slug: "understand-recipe-costs",
    title: "Build a useful recipe costing routine",
    category: "Inventory guide",
    intro:
      "Reliable recipe costs start with consistent ingredient quantities and purchase information.",
    sections: [
      [
        "Choose consistent units",
        "Record quantities in units your team can measure. Account for recipe yield and use the same portion assumptions each time.",
      ],
      [
        "Keep costs current",
        "Review ingredient prices when purchases change. Check recipes after adjusting portion sizes or preparation methods.",
      ],
      [
        "Reconcile with a stocktake",
        "Count actual stock and compare it with recorded consumption. Investigate differences before changing your recipes or prices.",
      ],
    ],
  },
];

export const features = ["billing", "kitchen", "inventory", "staff", "reports", "qr-ordering"].map(
  (slug) => featureCatalog.find((feature) => feature.slug === slug)!,
);
