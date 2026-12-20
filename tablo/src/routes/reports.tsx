import { PageHeader, CollectionState } from "@/components/workspace-ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { Loader2, LogIn, Search, X, FileText, ChevronLeft, ChevronRight, TrendingUp, ShoppingBag, DollarSign, Receipt, Download } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { CancellationHistory } from "@/components/cancellation-review";
import { AppLayout } from "@/components/app-layout";
import { PaymentReports } from "@/components/payment-reports";
import { useAuth } from "@/hooks/use-auth";
import { useNavigationAccess } from "@/hooks/use-navigation-access";
import { useEffectiveAccess } from "@/hooks/use-effective-access";
import { getEmployeeNavItems } from "@/config/navigation";
import { useReports, useAnalyticsSummary, useSalesOverTime, useTopItems } from "@/hooks/use-reports";
import { exportOrderHistory } from "@/services/api";
import { formatINR } from "@/lib/mock-data";
import { useTables } from "@/hooks/use-tables";
import { ReportOrderDto } from "@/services/api";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from "recharts";

export const Route = createFileRoute("/reports")({
  validateSearch: (search: Record<string, unknown>) => ({
    preset: typeof search.preset === "string" ? search.preset : undefined,
    startDate: typeof search.startDate === "string" ? search.startDate : undefined,
    endDate: typeof search.endDate === "string" ? search.endDate : undefined,
    tableId: typeof search.tableId === "string" ? search.tableId : undefined,
    search: typeof search.search === "string" ? search.search : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Order History — Tablo Reports" },
      { name: "description", content: "Historical order reporting." },
    ],
  }),
  component: ReportsPage,
});

function ReportsPage() {
  const { user, loading: authLoading } = useAuth();
  const permissions = useNavigationAccess();
  const entitlement = useEffectiveAccess();

  if (authLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-secondary/40">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return <SignInGate />;

  const canAccessReports =
    !permissions.isError &&
    !entitlement.isError &&
    getEmployeeNavItems(
      user.role,
      permissions.data ? permissions.data.allowedMenuIds : [],
    ).some(
      (item) =>
        item.id === "financial-reports" &&
        (!item.requiredCapabilities?.length ||
          item.requiredCapabilities.some(entitlement.hasCapability)),
    );

  return (
    <AppLayout>
      {canAccessReports && <ReportsInner />}
    </AppLayout>
  );
}

function SignInGate() {
  return (
    <div className="min-h-screen bg-secondary/40">
      <SiteHeader />
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-border bg-card p-10 shadow-card">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary-soft text-primary">
            <LogIn className="h-5 w-5" />
          </span>
          <h1 className="mt-4 font-display text-2xl font-bold">Admin sign in required</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The reports panel is private. Sign in with an admin account to continue.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <Link to="/auth" className="rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow hover:bg-primary/90">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

type DatePreset = "all" | "today" | "7d" | "14d" | "month" | "single" | "range";

function formatLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getPresetDates(preset: DatePreset): { startDate: string; endDate: string } {
  const now = new Date();
  const today = formatLocalDateInput(now);
  if (preset === "today") return { startDate: today, endDate: today };
  if (preset === "7d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { startDate: formatLocalDateInput(start), endDate: today };
  }
  if (preset === "14d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 13);
    return { startDate: formatLocalDateInput(start), endDate: today };
  }
  if (preset === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startDate: formatLocalDateInput(start), endDate: today };
  }
  if (preset === "single") return { startDate: today, endDate: today };
  return { startDate: "", endDate: "" };
}

function ReportsInner() {
  const routeSearch = Route.useSearch();
  const initialPreset: DatePreset =
    routeSearch.preset === "today" ||
    routeSearch.preset === "7d" ||
    routeSearch.preset === "14d" ||
    routeSearch.preset === "month" ||
    routeSearch.preset === "single" ||
    routeSearch.preset === "range"
      ? routeSearch.preset
      : routeSearch.startDate && routeSearch.startDate === routeSearch.endDate
      ? "single"
      : routeSearch.startDate || routeSearch.endDate
      ? "range"
      : "today";

  const initialDates =
    routeSearch.startDate || routeSearch.endDate
      ? { startDate: routeSearch.startDate ?? "", endDate: routeSearch.endDate ?? "" }
      : getPresetDates(initialPreset);

  const [datePreset, setDatePreset] = useState<DatePreset>(initialPreset);
  const [startDate, setStartDate] = useState(initialDates.startDate);
  const [endDate, setEndDate] = useState(initialDates.endDate);
  const [status, setStatus] = useState("all");
  const [tableId, setTableId] = useState(routeSearch.tableId || "all");
  const [search, setSearch] = useState(routeSearch.search || "");
  const [page, setPage] = useState(1);
  const pageSize = 20;

  useEffect(() => {
    if (routeSearch.preset || routeSearch.tableId) {
      document.getElementById("order-history")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [routeSearch.preset, routeSearch.tableId]);

  const selectPreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === "range") {
      setPage(1);
      return;
    }
    const next = getPresetDates(preset);
    setStartDate(next.startDate);
    setEndDate(next.endDate);
    setPage(1);
  };

  const { user } = useAuth();
  const restaurantId = user?.restaurantId || null;
  const { data: tables = [] } = useTables(restaurantId);

  const params = {
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    status,
    tableId,
  };

  const { data: reportsData, isLoading, isError } = useReports({
    ...params,
    search: search || undefined,
    page,
    pageSize,
  });

  const { data: summaryData, isLoading: isLoadingSummary, isError: summaryError, refetch: refetchSummary } = useAnalyticsSummary(params);
  const { data: salesData, isLoading: isLoadingSales } = useSalesOverTime(params);
  const { data: topItemsData, isLoading: isLoadingTopItems } = useTopItems(params);

  const [selectedOrder, setSelectedOrder] = useState<ReportOrderDto | null>(null);

  const handleApply = () => {
    setPage(1); // Reset to first page on new filter
  };

  const handleClear = () => {
    setDatePreset("all");
    setStartDate("");
    setEndDate("");
    setStatus("all");
    setTableId("all");
    setSearch("");
    setPage(1);
  };

  const [isExporting, setIsExporting] = useState(false);
  const handleExport = async () => {
    if (!reportsData || reportsData.totalCount === 0) {
      toast.error("No data available to export in this range.");
      return;
    }
    try {
      setIsExporting(true);
      await exportOrderHistory({ ...params, search: search || undefined });
      toast.success("Excel report exported successfully");
    } catch (error: any) {
      toast.error(error.message || "Failed to export Excel report");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <>
      <div className="min-h-screen bg-secondary/40">
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {restaurantId && (user?.role === "Admin" || user?.role === "Owner") && <CancellationHistory restaurantId={restaurantId} />}
        {restaurantId && <PaymentReports restaurantId={restaurantId} />}
        <div id="order-history" className="mb-6 scroll-mt-4"><PageHeader title="Order history" description="Order sales include unpaid orders. Order filters use UTC; payment collections use settlement dates in IST." actions={<button
            onClick={handleExport}
            disabled={isExporting || (reportsData && reportsData.totalCount === 0)}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
          >
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {isExporting ? "Exporting..." : "Export Excel"}
          </button>} /></div>

        {/* Filters */}
        <div className="mb-6 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-soft">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mr-1">
              Period:
            </span>
            {(
              [
                { id: "today", label: "Today" },
                { id: "7d", label: "7 Days" },
                { id: "14d", label: "14 Days" },
                { id: "month", label: "Monthly" },
                { id: "single", label: "Single Date" },
                { id: "range", label: "Date Range" },
                { id: "all", label: "All Time" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => selectPreset(opt.id)}
                className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  datePreset === opt.id
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
          {datePreset === "single" ? (
            <div className="flex flex-col gap-1 lg:col-span-2">
              <label className="text-xs font-medium text-muted-foreground">Single Date</label>
              <input
                type="date"
                aria-label="Single Date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1 lg:col-span-1">
                <label className="text-xs font-medium text-muted-foreground">Start Date</label>
                <input
                  type="date"
                  aria-label="Start Date"
                  value={startDate}
                  onChange={(e) => {
                    setDatePreset("range");
                    setStartDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div className="flex flex-col gap-1 lg:col-span-1">
                <label className="text-xs font-medium text-muted-foreground">End Date</label>
                <input
                  type="date"
                  aria-label="End Date"
                  value={endDate}
                  onChange={(e) => {
                    setDatePreset("range");
                    setEndDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </>
          )}
          <div className="flex flex-col gap-1 lg:col-span-1">
            <label className="text-xs font-medium text-muted-foreground">Status</label>
            <select value={status} onChange={e => setStatus(e.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring">
              <option value="all">All Statuses</option>
              <option value="Placed">Placed</option>
              <option value="Accepted">Accepted</option>
              <option value="Preparing">Preparing</option>
              <option value="Ready">Ready</option>
              <option value="Served">Served</option>
              <option value="Cancelled">Cancelled</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
          <div className="flex flex-col gap-1 lg:col-span-1">
            <label className="text-xs font-medium text-muted-foreground">Table</label>
            <select value={tableId} onChange={e => setTableId(e.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring">
              <option value="all">All Tables</option>
              {tables.map((t: any) => (
                <option key={t.id} value={t.id}>Table {t.tableNumber}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1 lg:col-span-1">
            <label className="text-xs font-medium text-muted-foreground">Search Order</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="e.g. ORD-0020" className="w-full rounded-md border border-border bg-background py-2 pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
            </div>
          </div>
          <div className="flex items-end gap-2 lg:col-span-1">
            <button onClick={handleApply} className="cursor-pointer flex-1 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
              Apply
            </button>
            <button onClick={handleClear} className="cursor-pointer flex-1 rounded-md border border-border bg-secondary px-3 py-2 text-sm font-semibold hover:bg-secondary/80">
              Clear
            </button>
          </div>
          </div>
        </div>

        <CollectionState error={summaryError} noun="report summary" retry={() => void refetchSummary()} />
        {/* Analytics Summary */}
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <DollarSign className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Order sales (not collections)</p>
                {isLoadingSummary ? (
                  <div className="h-8 w-24 animate-pulse rounded-md bg-secondary/50 mt-1" />
                ) : (
                  <h3 className="font-display text-2xl font-bold">{summaryError ? "—" : formatINR(summaryData?.totalRevenue || 0)}</h3>
                )}
              </div>
            </div>
          </div>
          
          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Receipt className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total Orders</p>
                {isLoadingSummary ? (
                  <div className="h-8 w-24 animate-pulse rounded-md bg-secondary/50 mt-1" />
                ) : (
                  <h3 className="font-display text-2xl font-bold">{summaryError ? "—" : summaryData?.totalOrders || 0}</h3>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-warning/10 text-warning">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Items Sold</p>
                {isLoadingSummary ? (
                  <div className="h-8 w-24 animate-pulse rounded-md bg-secondary/50 mt-1" />
                ) : (
                  <h3 className="font-display text-2xl font-bold">{summaryError ? "—" : summaryData?.totalItemsSold || 0}</h3>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <TrendingUp className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Avg Order Value</p>
                {isLoadingSummary ? (
                  <div className="h-8 w-24 animate-pulse rounded-md bg-secondary/50 mt-1" />
                ) : (
                  <h3 className="font-display text-2xl font-bold">{summaryError ? "—" : formatINR(summaryData?.averageOrderValue || 0)}</h3>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Charts & Top Items */}
        <div className="mb-6 grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-xl border border-border bg-card p-6 shadow-soft">
            <h3 className="mb-6 font-display text-lg font-bold">Order sales over time (UTC)</h3>
            <div className="h-[300px] w-full">
              {isLoadingSales ? (
                <div className="h-full w-full animate-pulse rounded-xl bg-secondary/30" />
              ) : salesData && salesData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={salesData.map(d => ({ ...d, date: new Date(d.date).toLocaleDateString("en-IN", { timeZone: "UTC" }) }))}
                    margin={{ top: 10, right: 16, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      dataKey="date"
                      axisLine={{ stroke: 'var(--border)' }}
                      tickLine={false}
                      tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                      dy={10}
                    />
                    <YAxis
                      width={78}
                      tickFormatter={(value) => formatINR(value)}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                    />
                    <RechartsTooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--card)',
                        color: 'var(--foreground)',
                        boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
                      }}
                      formatter={(value: number) => [formatINR(value), 'Revenue']}
                    />
                    <Line
                      type="monotone"
                      dataKey="revenue"
                      stroke="var(--primary)"
                      strokeWidth={3}
                      dot={{ r: 5, strokeWidth: 2.5, stroke: 'var(--primary)', fill: 'var(--card)' }}
                      activeDot={{ r: 7, strokeWidth: 2, stroke: 'var(--card)', fill: 'var(--primary)' }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-muted-foreground">
                  <TrendingUp className="h-8 w-8 mb-2 opacity-20" />
                  <p>No sales data for this period.</p>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-6 shadow-soft flex flex-col">
            <h3 className="mb-6 font-display text-lg font-bold">Top items (before tax / discount)</h3>
            <div className="flex-1 overflow-y-auto pr-2">
              {isLoadingTopItems ? (
                <div className="space-y-4">
                  {[1, 2, 3, 4, 5].map(i => (
                    <div key={i} className="h-12 w-full animate-pulse rounded-lg bg-secondary/30" />
                  ))}
                </div>
              ) : topItemsData && topItemsData.length > 0 ? (
                <div className="space-y-4">
                  {topItemsData.map((item, i) => (
                    <div key={i} className="flex items-center justify-between gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-muted-foreground">
                        {i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="truncate font-semibold text-sm">{item.itemName}</p>
                        <p className="text-xs text-muted-foreground">{item.quantitySold} sold</p>
                      </div>
                      <div className="text-right font-semibold text-sm">
                        {formatINR(item.revenue)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-muted-foreground">
                  <ShoppingBag className="h-8 w-8 mb-2 opacity-20" />
                  <p>No items sold.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Data Table */}
        <div className="min-w-0 overflow-x-auto rounded-xl border border-border bg-card shadow-soft">
          <table className="w-full text-sm">
            <thead className="hidden border-b border-border bg-secondary/50 text-left text-xs uppercase tracking-wider text-muted-foreground md:table-header-group">
              <tr>
                <th className="p-4 font-semibold">Order</th>
                <th className="p-4 font-semibold">Table</th>
                <th className="p-4 font-semibold">Date & Time</th>
                <th className="p-4 font-semibold">Items</th>
                <th className="p-4 font-semibold">Total</th>
                <th className="p-4 font-semibold">Status</th>
                <th className="p-4 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading && (
                <tr>
                  <td colSpan={7} className="p-10 text-center">
                    <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
                    <p className="mt-2 text-muted-foreground">Loading historical data...</p>
                  </td>
                </tr>
              )}
              {isError && (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-destructive">
                    Failed to load order history.
                  </td>
                </tr>
              )}
              {!isLoading && !isError && reportsData?.items.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-muted-foreground">
                    <FileText className="mx-auto h-8 w-8 mb-2 opacity-20" />
                    No orders match the selected filters.
                  </td>
                </tr>
              )}
              {!isLoading && reportsData && reportsData.items.map((order) => (
                <tr key={order.orderId} className="block p-4 md:table-row md:p-0 hover:bg-secondary/20 transition-colors">
                  <td className="block md:table-cell md:p-4 font-medium">
                    <span className="md:hidden font-semibold mr-2">Order:</span>
                    {order.displayOrderNumber}
                  </td>
                  <td className="block md:table-cell md:p-4 text-muted-foreground">
                    <span className="md:hidden font-semibold mr-2 text-foreground">Table:</span>
                    {order.tableName}
                  </td>
                  <td className="block md:table-cell md:p-4 text-muted-foreground">
                    <span className="md:hidden font-semibold mr-2 text-foreground">Date:</span>
                    {new Date(order.createdAt).toLocaleString()}
                  </td>
                  <td className="block md:table-cell md:p-4 text-muted-foreground">
                    <span className="md:hidden font-semibold mr-2 text-foreground">Items:</span>
                    {order.items.reduce((acc, i) => acc + i.quantity, 0)}
                  </td>
                  <td className="block md:table-cell md:p-4 font-semibold">
                    <span className="md:hidden mr-2">Total:</span>
                    {formatINR(order.totalAmount)}
                  </td>
                  <td className="block md:table-cell md:p-4">
                    <span className="md:hidden font-semibold mr-2">Status:</span>
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      order.status === 'Served' ? 'bg-primary/10 text-primary' :
                      order.status === 'Ready' ? 'bg-warning/10 text-warning' :
                      order.status === 'Cancelled' || order.status === 'Rejected' ? 'bg-destructive/10 text-destructive' :
                      'bg-primary/10 text-primary'
                    }`}>
                      {order.status}
                    </span>
                    {order.exceptionReason && (
                      <div className="mt-1 text-[11px] text-destructive/80 line-clamp-1 max-w-[120px]" title={order.exceptionReason}>
                        {order.exceptionReason}
                      </div>
                    )}
                  </td>
                  <td className="block mt-4 md:mt-0 md:table-cell md:p-4 text-right">
                    <button onClick={() => setSelectedOrder(order)} className="inline-flex w-full md:w-auto items-center justify-center rounded-md border border-border bg-background px-3 py-1.5 text-sm font-semibold hover:bg-secondary">
                      Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          
          {/* Pagination */}
          {!isLoading && reportsData && reportsData.totalPages > 0 && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3 bg-secondary/10">
              <div className="text-sm text-muted-foreground">
                Showing <span className="font-semibold">{(page - 1) * pageSize + 1}</span> to <span className="font-semibold">{Math.min(page * pageSize, reportsData.totalCount)}</span> of <span className="font-semibold">{reportsData.totalCount}</span> results
              </div>
              <div className="flex items-center gap-2">
                <button 
                  disabled={page <= 1}
                  onClick={() => setPage(p => p - 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card disabled:opacity-50 hover:bg-secondary"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-sm font-medium">Page {page} of {reportsData.totalPages}</span>
                <button 
                  disabled={page >= reportsData.totalPages}
                  onClick={() => setPage(p => p + 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card disabled:opacity-50 hover:bg-secondary"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Details Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-card shadow-card animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border bg-secondary/30 px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-bold">Order {selectedOrder.displayOrderNumber}</h2>
                <p className="text-xs text-muted-foreground">Table {selectedOrder.tableName} &bull; {new Date(selectedOrder.createdAt).toLocaleString()}</p>
              </div>
              <button onClick={() => setSelectedOrder(null)} className="rounded-full p-2 hover:bg-secondary">
                <X className="h-5 w-5" />
              </button>
            </div>
            
            {selectedOrder.exceptionReason && (
              <div className="bg-destructive/10 px-6 py-3 border-b border-destructive/30 text-sm text-destructive">
                <span className="font-semibold block mb-0.5">Exception Reason:</span>
                {selectedOrder.exceptionReason}
              </div>
            )}

            <div className="p-6 max-h-[60vh] overflow-y-auto">
              <div className="space-y-4">
                {selectedOrder.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between items-start gap-4 pb-4 border-b border-border last:border-0 last:pb-0">
                    <div className="flex gap-3">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
                        {item.quantity}
                      </div>
                      <div>
                        <p className="font-semibold text-sm leading-tight">{item.itemNameSnapshot}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Historical Price: {formatINR(item.unitPrice)}</p>
                      </div>
                    </div>
                    <p className="font-semibold whitespace-nowrap">{formatINR(item.lineTotal)}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="border-t border-border bg-secondary/20 p-6 flex flex-col gap-2">
              <div className="flex justify-between items-center text-sm text-muted-foreground">
                <span>Subtotal</span>
                <span>{formatINR(selectedOrder.subtotal || 0)}</span>
              </div>
              <div className="flex justify-between items-center text-sm text-muted-foreground">
                <span>GST</span>
                <span>{formatINR(selectedOrder.tax || 0)}</span>
              </div>
              {selectedOrder.discount > 0 && (
                <div className="flex justify-between items-center text-sm text-muted-foreground">
                  <span>Discount</span>
                  <span>-{formatINR(selectedOrder.discount)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-2 border-t border-border/50">
                <span className="font-semibold text-muted-foreground">Total Paid</span>
                <span className={`font-display text-xl font-bold ${selectedOrder.status === 'Cancelled' || selectedOrder.status === 'Rejected' ? 'line-through text-muted-foreground' : 'text-primary'}`}>{formatINR(selectedOrder.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </>
  );
}
