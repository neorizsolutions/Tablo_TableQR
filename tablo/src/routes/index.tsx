import { WebsitePage } from "@/website/website";
import { EmployeeMenuLink } from "@/components/employee-menu-link";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Bell,
  ChefHat,
  Coffee,
  CreditCard,
  Utensils,
  Package,
  Receipt,
  Flame,
  AlertCircle,
  ShoppingCart,
  Plus,
  TrendingUp,
  UtensilsCrossed,
  ArrowUpRight,
  Wallet,
  Sun,
  Moon,
} from "lucide-react";

import { WaiterAlerts } from "@/components/waiter-orders";
import { useWaiterOrders } from "@/hooks/use-waiter-orders";
import { AppLayout } from "@/components/app-layout";
import { useAuth } from "@/hooks/use-auth";
import { useEffectiveAccess } from "@/hooks/use-effective-access";
import { useNavigationAccess } from "@/hooks/use-navigation-access";
import { CAPABILITIES, getEmployeeNavItems } from "@/config/navigation";

import { useOrders } from "@/hooks/use-orders";
import { useActiveServiceRequests } from "@/hooks/use-service-requests";
import { getServiceTables } from "@/services/service-desk";
import { getIngredients } from "@/services/inventory";
import { getPaymentReport } from "@/services/payment-reports";
import { formatINR } from "@/lib/mock-data";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tablo — Scan. Order. Serve. QR ordering for restaurants" },
      {
        name: "description",
        content:
          "Restaurant POS, staff ordering, kitchen workflows, billing and inventory, connected with Tablo.",
      },
      { property: "og:title", content: "Tablo — Scan. Order. Serve." },
      {
        property: "og:description",
        content: "Restaurant POS, kitchen workflows, billing and inventory for connected restaurant service.",
      },
    ],
  }),
  component: RootIndexPage,
});

function RootIndexPage() {
  const { user, isStaff, loading } = useAuth();

  if (loading) return null;

  // If user is authenticated as restaurant staff/admin/owner, show Executive Operational Overview
  if (user && (isStaff || user.role === "Owner")) {
    return <OperationalOverview />;
  }

  // Otherwise, show public landing page
  return <WebsitePage page="home" />;
}

/* ==========================================================================
   AUTHENTICATED RESTAURANT OPERATIONAL OVERVIEW
   Surfaces active orders, kitchen delays, bill requests, and low stock
   ========================================================================== */
function OperationalOverview() {
  const { user, roles } = useAuth();
  const permissions = useNavigationAccess();
  const { hasCapability } = useEffectiveAccess();
  const role = roles[0] || user?.role || "";
  const allowedIds = useMemo(
    () => new Set(getEmployeeNavItems(role, permissions.data ? permissions.data.allowedMenuIds : []).map((item) => item.id)),
    [role, permissions.data?.allowedMenuIds],
  );
  const canViewOrders =
    allowedIds.has("overview") ||
    allowedIds.has("orders-servicedesk") ||
    allowedIds.has("kitchen-queue") ||
    allowedIds.has("staff-order-taking") ||
    allowedIds.has("table-billing");
  const canViewServiceRequests = allowedIds.has("overview") || allowedIds.has("orders-servicedesk");
  const canViewFloorTables =
    allowedIds.has("orders-servicedesk") ||
    allowedIds.has("staff-order-taking") ||
    allowedIds.has("table-billing") ||
    allowedIds.has("cashier-billing");
  const showStockAlerts = allowedIds.has("inventory-stock") &&
    hasCapability(CAPABILITIES.InventoryCore);
  const restaurantId = user?.restaurantId || "22222222-0000-0000-0000-000000000001";

  const waiterFeed = useWaiterOrders(user?.restaurantId, user?.id, allowedIds.has("orders-servicedesk"));
  const { data: orders = [], refetch: refetchOrders } = useOrders(canViewOrders ? restaurantId : null);
  const { data: serviceRequests = [] } = useActiveServiceRequests(canViewServiceRequests ? restaurantId : null);

  const tablesQuery = useQuery({
    queryKey: ["serviceTables", restaurantId],
    queryFn: () => getServiceTables(restaurantId),
    refetchInterval: 15000,
    enabled: canViewFloorTables,
  });

  const ingredientsQuery = useQuery({
    queryKey: ["ingredients", restaurantId],
    queryFn: () => getIngredients(restaurantId),
    refetchInterval: 30000,
    enabled: showStockAlerts,
  });

  // Today's IST Date string (YYYY-MM-DD)
  const todayStr = useMemo(() => {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  }, []);

  // Today's payment reports query for Daily Sales & Settlement Breakdown
  const paymentReportQuery = useQuery({
    queryKey: ["paymentReports", restaurantId, { startDate: todayStr, endDate: todayStr }],
    queryFn: () => getPaymentReport(restaurantId, { startDate: todayStr, endDate: todayStr, pageSize: 50 }),
    refetchInterval: 15000,
    enabled: !!restaurantId && allowedIds.has("financial-reports"),
  });

  const tables = tablesQuery.data || [];
  const ingredients = ingredientsQuery.data || [];

  // Live Time clock & Shift tracking (auto-refreshes every 30s)
  const [currentDate, setCurrentDate] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentDate(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const timeFormatted = useMemo(() => {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(currentDate);
  }, [currentDate]);

  const currentShift = useMemo(() => {
    const istFormatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    });
    const parts = istFormatter.formatToParts(currentDate);
    const hour = Number(parts.find((p) => p.type === "hour")?.value || 0);
    const minute = Number(parts.find((p) => p.type === "minute")?.value || 0);
    const decHour = hour + minute / 60;

    if (decHour >= 6 && decHour < 11.5) {
      return {
        id: "breakfast",
        name: "Breakfast",
        period: "06:00 - 11:30 AM",
        category: "Breakfast",
        icon: Coffee,
      };
    } else if (decHour >= 11.5 && decHour < 16) {
      return {
        id: "lunch",
        name: "Lunch",
        period: "11:30 AM - 04:00 PM",
        category: "Lunch",
        icon: Sun,
      };
    } else if (decHour >= 16 && decHour < 19.5) {
      return {
        id: "snacks",
        name: "Snacks",
        period: "04:00 - 07:30 PM",
        category: "Snacks",
        icon: Utensils,
      };
    } else {
      return {
        id: "dinner",
        name: "Dinner",
        period: "07:30 - 11:30 PM",
        category: "Dinner",
        icon: Moon,
      };
    }
  }, [currentDate]);

  const allShifts = [
    { id: "breakfast", name: "Breakfast", period: "06:00 - 11:30 AM", category: "Breakfast", icon: Coffee },
    { id: "lunch", name: "Lunch", period: "11:30 AM - 04:00 PM", category: "Lunch", icon: Sun },
    { id: "snacks", name: "Snacks", period: "04:00 - 07:30 PM", category: "Snacks", icon: Utensils },
    { id: "dinner", name: "Dinner", period: "07:30 - 11:30 PM", category: "Dinner", icon: Moon },
  ];

  // Daily Sales Metrics Calculations
  const todayRevenue = paymentReportQuery.data?.totalCollected ?? 0;
  const settledBillsCount = paymentReportQuery.data?.settledBillCount ?? 0;
  const cashTotal = paymentReportQuery.data?.cash ?? 0;
  const upiTotal = paymentReportQuery.data?.upi ?? 0;
  const cardTotal = paymentReportQuery.data?.card ?? 0;
  const avgTicket = settledBillsCount > 0 ? todayRevenue / settledBillsCount : 0;

  // Orders Metrics Calculations
  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== "served" && o.status !== "cancelled" && o.status !== "rejected"),
    [orders]
  );

  const preparingOrders = useMemo(
    () => orders.filter((o) => o.status === "preparing"),
    [orders]
  );

  const todayOrders = useMemo(() => {
    return orders.filter((o) => {
      if (!o.placed_at) return true;
      const d = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(o.placed_at));
      return d === todayStr;
    });
  }, [orders, todayStr]);

  // Delayed orders (>15 minutes since placed)
  const delayedOrders = useMemo(() => {
    const now = Date.now();
    return preparingOrders.filter((o) => {
      const placedTime = new Date(o.placed_at).getTime();
      return now - placedTime > 15 * 60 * 1000;
    });
  }, [preparingOrders]);

  const billRequests = useMemo(
    () => serviceRequests.filter((r) => r.type === "RequestBill"),
    [serviceRequests]
  );

  const lowStockIngredients = useMemo(
    () => ingredients.filter((ing) => ing.isLowStock || (ing.lowStockThreshold != null && ing.onHandQuantity <= ing.lowStockThreshold)),
    [ingredients]
  );

  const totalFloorBalance = useMemo(
    () => tables.reduce((acc, t) => acc + (t.openBillTotal || 0), 0),
    [tables]
  );

  const occupiedTables = useMemo(
    () => tables.filter((t) => t.status === "Occupied" || (t.activeOrdersCount && t.activeOrdersCount > 0)),
    [tables]
  );

  const restaurantDisplayName = user?.restaurantName || "Your restaurant";

  return (
    <AppLayout>
      <div className="min-h-screen bg-secondary/40">
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
          <WaiterAlerts feed={waiterFeed} employeeId={user?.id} />
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-border/60">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                  Operations Overview
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                <span className="text-[11px] font-semibold text-muted-foreground">
                  Live Shift: {currentShift.name} ({currentShift.period}) · {timeFormatted} IST
                </span>
              </div>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold">
                {restaurantDisplayName}
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Daily collections, active orders and the current service at a glance.
              </p>
            </div>

            {/* Quick Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              <EmployeeMenuLink
                to="/dashboard"
                search={{ tab: "order" }}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-soft hover:bg-primary/95 transition"
              >
                <Plus className="h-3.5 w-3.5" /> Take Staff Order
              </EmployeeMenuLink>
              <EmployeeMenuLink
                to="/admin"
                search={{ tab: "parcel" }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold shadow-soft hover:bg-secondary transition"
              >
                <ShoppingCart className="h-3.5 w-3.5 text-primary" /> Parcel Counter
              </EmployeeMenuLink>
              <EmployeeMenuLink
                to="/dashboard"
                search={{ tab: "kitchen" }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold shadow-soft hover:bg-secondary transition"
              >
                <ChefHat className="h-3.5 w-3.5 text-primary" /> Kitchen Queue
              </EmployeeMenuLink>
              <EmployeeMenuLink
                to="/inventory"
                search={{ tab: "ingredients" }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold shadow-soft hover:bg-secondary transition"
              >
                <Package className="h-3.5 w-3.5 text-primary" /> Stock & Recipes
              </EmployeeMenuLink>
              <EmployeeMenuLink
                to="/reports"
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold shadow-soft hover:bg-secondary transition"
              >
                <Receipt className="h-3.5 w-3.5 text-primary" /> Payment Reports
              </EmployeeMenuLink>
            </div>
          </div>

          {/* Time-Based Meal Shift & Menu Quick Launch Strip */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/50">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-success"></span>
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-foreground uppercase tracking-wider">
                      Current Service: {currentShift.name} Shift
                    </span>
                    <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20 py-0">
                      {timeFormatted} IST
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Operating window: {currentShift.period} · Click any meal shift below to launch order taking with that time-based menu preselected.
                  </p>
                </div>
              </div>

              {/* Direct Quick Launch for Current Shift */}
              <div className="flex items-center gap-2 shrink-0">
                <EmployeeMenuLink
                  to="/dashboard"
                  search={{ tab: "order", category: currentShift.category }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/30 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition"
                >
                  <currentShift.icon className="h-3.5 w-3.5" />
                  Order {currentShift.name} Menu
                </EmployeeMenuLink>
                <EmployeeMenuLink
                  to="/admin"
                  search={{ tab: "parcel", category: currentShift.category }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/50 px-3 py-1.5 text-xs font-semibold hover:bg-secondary transition"
                >
                  <Package className="h-3.5 w-3.5 text-muted-foreground" />
                  Takeaway Parcel
                </EmployeeMenuLink>
              </div>
            </div>

            {/* 4 Clickable Time-Based Meal Periods */}
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {allShifts.map((shift) => {
                const isCurrent = shift.id === currentShift.id;
                const ShiftIcon = shift.icon;
                return (
                  <EmployeeMenuLink
                    key={shift.id}
                    to="/dashboard"
                    search={{ tab: "order", category: shift.category }}
                    className={`group relative p-3 rounded-xl border text-left transition hover:scale-[1.01] hover:shadow-soft flex flex-col justify-between ${
                      isCurrent
                        ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                        : "border-border bg-background/50 hover:border-primary/40 hover:bg-card"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-bold text-xs text-foreground">
                        <ShiftIcon className={`h-3.5 w-3.5 ${isCurrent ? "text-primary" : "text-muted-foreground"}`} />
                        {shift.name}
                      </span>
                      {isCurrent && (
                        <span className="rounded-full bg-primary text-primary-foreground px-1.5 py-0.2 text-[9px] font-black uppercase tracking-wider">
                          Active Now
                        </span>
                      )}
                    </div>
                    <div className="mt-2 text-[10px] text-muted-foreground">
                      {shift.period}
                    </div>
                    <div className="mt-2 pt-1.5 border-t border-border/40 flex items-center justify-between text-[10px] font-semibold text-primary group-hover:underline">
                      <span>Launch {shift.name} Menu</span>
                      <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" />
                    </div>
                  </EmployeeMenuLink>
                );
              })}
            </div>
          </div>

          {paymentReportQuery.isError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Payment collections could not load. <button type="button" className="font-medium underline" onClick={() => void paymentReportQuery.refetch()}>Try again</button></p>}
          {/* Today's Daily Sales & Financial Pulse (Primary Executive Metrics) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-primary" />
                Today's Sales & Settlement Reconciliation
              </h2>
              <EmployeeMenuLink
                to="/reports"
                className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
              >
                Detailed Ledger & Receipts <ArrowRight className="h-3 w-3" />
              </EmployeeMenuLink>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* 1. Daily Sales Collected */}
              <EmployeeMenuLink
                to="/reports"
                className="group rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-primary/50 hover:shadow-soft transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Today's Daily Sales
                    </span>
                    <span className="p-2 rounded-xl bg-success/10 text-success group-hover:bg-success group-hover:text-white transition">
                      <Receipt className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-3 text-2xl font-semibold font-display tabular-nums text-foreground">
                    {paymentReportQuery.data ? formatINR(todayRevenue) : "—"}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <strong className="text-foreground">{settledBillsCount}</strong> settled bills · Avg <strong className="text-foreground">{paymentReportQuery.data ? formatINR(avgTicket) : "—"}</strong>
                  </p>
                </div>
                <div className="mt-4 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] font-semibold text-primary">
                  <span>View Payment Reports</span>
                  <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </div>
              </EmployeeMenuLink>

              {/* 2. Payment Method Split */}
              <EmployeeMenuLink
                to="/reports"
                className="group rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-primary/50 hover:shadow-soft transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Settlement Methods
                    </span>
                    <span className="p-2 rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition">
                      <Wallet className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between font-medium">
                      <span className="text-muted-foreground">Cash:</span>
                      <span className="font-bold text-foreground">{paymentReportQuery.data ? formatINR(cashTotal) : "—"}</span>
                    </div>
                    <div className="flex items-center justify-between font-medium">
                      <span className="text-muted-foreground">UPI / QR:</span>
                      <span className="font-bold text-foreground">{paymentReportQuery.data ? formatINR(upiTotal) : "—"}</span>
                    </div>
                    <div className="flex items-center justify-between font-medium">
                      <span className="text-muted-foreground">Card:</span>
                      <span className="font-bold text-foreground">{paymentReportQuery.data ? formatINR(cardTotal) : "—"}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-3 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] font-semibold text-primary">
                  <span>Reconcile Ledger</span>
                  <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </div>
              </EmployeeMenuLink>

              {/* 3. Open Floor Balance */}
              <EmployeeMenuLink
                to="/dashboard"
                search={{ tab: "billing" }}
                className="group rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-primary/50 hover:shadow-soft transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Live Unbilled Balance
                    </span>
                    <span className="p-2 rounded-xl bg-amber-500/10 text-amber-700 group-hover:bg-amber-600 group-hover:text-white transition">
                      <CreditCard className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-3 text-2xl font-semibold font-display tabular-nums text-foreground">
                    {formatINR(totalFloorBalance)}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Across <strong className="text-foreground">{occupiedTables.length}</strong> active dining tables
                  </p>
                </div>
                <div className="mt-4 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] font-semibold text-primary">
                  <span>Table Billing & Settlement</span>
                  <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </div>
              </EmployeeMenuLink>

              {/* 4. Today's Order Volume */}
              <EmployeeMenuLink
                to="/dashboard"
                search={{ tab: "floor" }}
                className="group rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-primary/50 hover:shadow-soft transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Today's Order Volume
                    </span>
                    <span className="p-2 rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition">
                      <ShoppingCart className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-3 text-2xl font-semibold font-display tabular-nums text-foreground">
                    {todayOrders.length}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <strong className="text-foreground">{activeOrders.length}</strong> in progress · <strong className="text-foreground">{todayOrders.length - activeOrders.length}</strong> served
                  </p>
                </div>
                <div className="mt-4 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] font-semibold text-primary">
                  <span>View Floor Orders</span>
                  <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </div>
              </EmployeeMenuLink>
            </div>
          </div>

          {/* 4 Primary Operational Metric Cards with Direct Filtered Links */}
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <UtensilsCrossed className="h-3.5 w-3.5 text-primary" />
              Live Operations & Kitchen Command
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* 1. Active Floor Orders */}
            <EmployeeMenuLink
              to="/dashboard"
              search={{ tab: "floor" }}
              className="group rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-primary/50 hover:shadow-soft transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Active Floor Orders
                  </span>
                  <span className="p-2 rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition">
                    <UtensilsCrossed className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-semibold font-display tabular-nums text-foreground">
                  {activeOrders.length}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Open floor balance: <strong className="text-foreground">{formatINR(totalFloorBalance)}</strong>
                </p>
              </div>
              <div className="mt-4 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] font-semibold text-primary">
                <span>View Floor & Billing</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </div>
            </EmployeeMenuLink>

            {/* 2. Kitchen Delays & Queue */}
            <EmployeeMenuLink
              to="/dashboard"
              search={{ tab: "kitchen" }}
              className={`group rounded-2xl border p-5 shadow-xs transition flex flex-col justify-between ${
                delayedOrders.length > 0
                  ? "border-destructive/40 bg-destructive/5 hover:border-destructive"
                  : "border-border bg-card hover:border-primary/50 hover:shadow-soft"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Kitchen Queue & Delays
                  </span>
                  <span
                    className={`p-2 rounded-xl transition ${
                      delayedOrders.length > 0
                        ? "bg-destructive text-destructive-foreground"
                        : "bg-amber-500/10 text-amber-700"
                    }`}
                  >
                    <Flame className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-semibold font-display tabular-nums text-foreground">
                  {preparingOrders.length}
                </div>
                <div className="mt-1 text-xs">
                  {delayedOrders.length > 0 ? (
                    <span className="font-bold text-destructive flex items-center gap-1">
                      <AlertCircle className="h-3 w-3" /> {delayedOrders.length} ticket(s) &gt;15 min delay
                    </span>
                  ) : (
                    <span className="text-success font-medium">All tickets on schedule</span>
                  )}
                </div>
              </div>
              <div className="mt-4 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] font-semibold text-primary">
                <span>Open Kitchen Queue</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </div>
            </EmployeeMenuLink>

            {/* 3. Service Calls & Bill Requests */}
            <EmployeeMenuLink
              to="/dashboard"
              search={{ tab: "floor" }}
              className={`group rounded-2xl border p-5 shadow-xs transition flex flex-col justify-between ${
                serviceRequests.length > 0
                  ? "border-amber-400 bg-amber-500/5 hover:border-amber-500"
                  : "border-border bg-card hover:border-primary/50 hover:shadow-soft"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Guest Calls & Bills
                  </span>
                  <span className="p-2 rounded-xl bg-amber-500/10 text-amber-700 group-hover:bg-amber-600 group-hover:text-white transition">
                    <Bell className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-semibold font-display tabular-nums text-foreground">
                  {serviceRequests.length}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {billRequests.length > 0 ? (
                    <span className="font-semibold text-amber-700">
                      {billRequests.length} guest(s) requested check
                    </span>
                  ) : (
                    <span>No unhandled table requests</span>
                  )}
                </div>
              </div>
              <div className="mt-4 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] font-semibold text-primary">
                <span>Manage Table Requests</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </div>
            </EmployeeMenuLink>

            {/* 4. Low Stock Ingredients Alert */}
            {showStockAlerts && <EmployeeMenuLink
              to="/inventory"
              search={{ tab: "ingredients" }}
              className={`group rounded-2xl border p-5 shadow-xs transition flex flex-col justify-between ${
                lowStockIngredients.length > 0
                  ? "border-warning/40 bg-warning/5 hover:border-warning"
                  : "border-border bg-card hover:border-primary/50 hover:shadow-soft"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Low Stock Alerts
                  </span>
                  <span className="p-2 rounded-xl bg-destructive/10 text-destructive group-hover:bg-destructive group-hover:text-white transition">
                    <Package className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-semibold font-display tabular-nums text-foreground">
                  {lowStockIngredients.length}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {lowStockIngredients.length > 0 ? (
                    <span className="font-bold text-destructive">
                      Requires reorder / PO issue
                    </span>
                  ) : (
                    <span className="text-success font-medium">All ingredients in stock</span>
                  )}
                </div>
              </div>
              <div className="mt-4 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] font-semibold text-primary">
                <span>Review Stock & POs</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </div>
            </EmployeeMenuLink>}
            </div>
          </div>

          {/* Quick Floor Status Glance (10 Tables) */}
          {canViewFloorTables && (
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-foreground">Live Floor Status Glance</h2>
                <p className="text-xs text-muted-foreground">
                  Tap any table to start taking an order or manage dining groups.
                </p>
              </div>
              <EmployeeMenuLink
                to="/dashboard"
                search={{ tab: "order" }}
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                Go to Staff Order Taking <ArrowRight className="h-3 w-3" />
              </EmployeeMenuLink>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 md:grid-cols-5 lg:grid-cols-10 gap-2.5">
              {tables.map((t) => {
                const isOccupied = t.status === "Occupied" || (t.activeOrdersCount && t.activeOrdersCount > 0);
                const isBillReq = t.status === "Bill Requested";

                return (
                  <EmployeeMenuLink
                    key={t.id}
                    to="/dashboard"
                    search={{ tab: "order", table: t.id }}
                    className={`p-3 rounded-xl border text-center transition hover:scale-[1.03] shadow-2xs ${
                      isBillReq
                        ? "border-amber-400 bg-amber-500/10 text-amber-900"
                        : isOccupied
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-border bg-secondary/30 text-foreground hover:bg-secondary"
                    }`}
                  >
                    <div className="font-display font-black text-lg">#{t.tableNumber}</div>
                    <div className="text-[10px] font-bold uppercase mt-0.5">
                      {isBillReq ? "Bill" : isOccupied ? "Active" : "Open"}
                    </div>
                  </EmployeeMenuLink>
                );
              })}
            </div>
          </div>
          )}
        </main>
      </div>
    </AppLayout>
  );
}
