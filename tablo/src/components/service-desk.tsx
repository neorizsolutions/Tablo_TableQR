import { useEffect, useMemo, useRef, useState } from "react";
import { CookingNoteEditor, CookingNoteField } from "@/components/cooking-note";
import { editNote, staffLineKey } from "@/lib/cooking-notes";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HubConnectionBuilder } from "@microsoft/signalr";
import { toast } from "sonner";
import { useMenu } from "@/hooks/use-menu";
import { useAuth, useCanPrintBills } from "@/hooks/use-auth";
import { useNavigationAccess } from "@/hooks/use-navigation-access";
import { getEmployeeNavItems } from "@/config/navigation";
import { useActiveServiceRequests, useManageServiceRequest } from "@/hooks/use-service-requests";
import { imageFor } from "@/lib/menu-images";
import { API_BASE_URL } from "@/services/apiClient";
import {
  getBillReview,
  serviceDeskRequest,
  getDiningGroups,
  getServiceTables,
  submitStaffOrder,
  createDiningGroup,
  splitTableBill,
  getBillSplitPreview,
  ServiceDeskError,
  type StaffOrderRequest,
  type ServiceTable,
  type DiningGroup,
  type TableBill,
  type BillReview,
  type RecentSettledBill,
} from "@/services/service-desk";
import { FloorRecovery } from "./floor-recovery";
import { FloorBills } from "./floor-bills";
import { formatINR } from "@/lib/mock-data";
import { clearDefinitivelyFailedOperation } from "@/services/pending-operation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Search,
  Filter,
  Plus,
  ArrowLeft,
  RotateCw,
  CheckCircle2,
  Split,
  Users,
  Utensils,
  AlertCircle,
  Loader2,
  Sparkles,
  Clock,
  Receipt,
  ShoppingBag,
  Flame,
  Pause,
  Printer,
  ArrowRight,
} from "lucide-react";

interface Line {
  lineId: string;
  menuItemId: string;
  name: string;
  quantity: number;
  price: number;
  releaseState?: "Fired" | "Held";
  courseName?: string;
  packingIntent?: "DineIn" | "Takeaway";
  selectedModifiers?: { modifierGroupId: string; modifierOptionId: string; optionName: string; priceDelta: number }[];
  specialInstructions?: string;
}

interface Pending {
  request: StaffOrderRequest;
  lines: Line[];
}

function saved(key: string): Pending | null {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

function getDraftKey(restaurantId: string, employeeId: string, tableId: string, groupId?: string): string {
  return `tablo_staff_draft_${restaurantId}_${employeeId}_${tableId}_${groupId || "whole"}`;
}

function getTableDraftItemsCount(restaurantId: string, employeeId: string, tableId: string): number {
  let count = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`tablo_staff_draft_${restaurantId}_${employeeId}_${tableId}`)) {
        const d = JSON.parse(localStorage.getItem(k) || "[]");
        if (Array.isArray(d)) {
          count += d.reduce((s: number, item: any) => s + (item.quantity || 0), 0);
        }
      }
    }
  } catch {
    // Ignored
  }
  return count;
}

const control = "rounded-xl border bg-background px-3 py-2 text-sm";
const button = "rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-40";

export function ServiceDesk({
  restaurantId,
  employeeId,
  initialTableId,
  initialGroupId,
  initialSearch,
  mode = "all",
}: {
  restaurantId: string;
  employeeId: string;
  initialTableId?: string;
  initialGroupId?: string;
  initialSearch?: string;
  mode?: "all" | "order-only" | "bills-only";
}) {
  const cache = useQueryClient();
  const canPrintBills = useCanPrintBills();
  const [partyCode, setPartyCode] = useState("");
  const [partyCodeBusy, setPartyCodeBusy] = useState(false);
  const [tableId, setTable] = useState(initialTableId || "");
  const normalizedInitialGroupId = initialGroupId === "whole-table" ? "" : initialGroupId;
  const [selectedGroupId, setGroup] = useState(normalizedInitialGroupId);
  const groupId = selectedGroupId ?? "";
  useEffect(() => setPartyCode(""), [tableId, groupId]);
  const [tableSearch, setTableSearch] = useState("");
  const [tableStatusFilter, setTableStatusFilter] = useState<"all" | "available" | "active" | "drafts">(
    mode === "bills-only" ? "active" : "all"
  );
  const navigate = useNavigate();
  const { user, roles } = useAuth();
  const navAccess = useNavigationAccess();
  const canOpenOrderHistory = useMemo(() => {
    if (!user) return false;
    const role = roles[0] || user.role;
    return getEmployeeNavItems(role, navAccess.data ? navAccess.data.allowedMenuIds : []).some(
      (item) => item.id === "financial-reports"
    );
  }, [user, roles, navAccess.data]);
  const [isNewGroupModalOpen, setIsNewGroupModalOpen] = useState(false);
  const [isSplitBillModalOpen, setIsSplitBillModalOpen] = useState(false);

  useEffect(() => {
    setTable(initialTableId || "");
    setGroup(normalizedInitialGroupId);
  }, [initialTableId, normalizedInitialGroupId]);

  const [loadedDraftKey, setLoadedDraftKey] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [search, setSearch] = useState(initialSearch || "");

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [initialSearch]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [auth, setAuth] = useState(false);
  const [customizingItem, setCustomizingItem] = useState<any | null>(null);
  const running = useRef(false);

  const tables = useQuery({
    queryKey: ["serviceTables", restaurantId],
    queryFn: () => getServiceTables(restaurantId),
    refetchInterval: 15000,
  });

  const { data: serviceRequests = [] } = useActiveServiceRequests(restaurantId);
  const { mutateAsync: manageServiceReq } = useManageServiceRequest();
  const [closingBillReqId, setClosingBillReqId] = useState<string | null>(null);

  const handleCloseBillAndSendToCashier = async (reqId: string, tableNumber?: number) => {
    try {
      setClosingBillReqId(reqId);
      await manageServiceReq({ id: reqId, action: "complete" });
      toast.success(`Table #${tableNumber || table?.tableNumber || ""} bill closed and sent to Cashier for settlement!`);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["serviceRequests", restaurantId] }),
        cache.invalidateQueries({ queryKey: ["serviceTables", restaurantId] }),
        cache.invalidateQueries({ queryKey: ["tableBill", restaurantId] }),
        cache.invalidateQueries({ queryKey: ["orders"] }),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Failed to close bill request.");
    } finally {
      setClosingBillReqId(null);
    }
  };

  // Enriched tables with live guest service requests (e.g. Bill Requested)
  const enrichedTables = useMemo(() => {
    const list = tables.data || [];
    return list.map((t) => {
      const tableRequests = serviceRequests.filter(
        (r) => r.tableId === t.id && (r.status === "Pending" || r.status === "Acknowledged")
      );
      const billReq = tableRequests.find((r) => r.type === "RequestBill");
      const hasCallWaiter = tableRequests.some((r) => r.type === "CallWaiter");

      let status = t.status;
      let billReadyGroups = t.billReadyGroups;

      if (billReq) {
        status = "Bill Requested";
        // When customer requested bill, waiter needs to close it before it appears in Cashier ready strip
        if (mode === "bills-only") {
          billReadyGroups = [];
        }
      }

      return {
        ...t,
        status,
        billReadyGroups,
        hasPendingBillRequest: !!billReq,
        hasPendingWaiterCall: hasCallWaiter,
        activeBillRequestId: billReq?.id,
      };
    });
  }, [tables.data, serviceRequests, mode]);

  const groups = useQuery({
    queryKey: ["diningGroups", restaurantId, tableId],
    queryFn: () => getDiningGroups(restaurantId, tableId),
    enabled: !!tableId,
    refetchInterval: 15000,
  });

  const review = useQuery({
    queryKey: ["tableBill", restaurantId, tableId, groupId],
    queryFn: () => getBillReview(restaurantId, tableId, groupId || undefined),
    enabled: !!tableId,
    refetchInterval: 15000,
  });

  const menu = useMenu(restaurantId);
  const table = enrichedTables.find((t) => t.id === tableId);
  const activeBillReq = serviceRequests.find(
    (r) => r.tableId === tableId && r.type === "RequestBill" && (r.status === "Pending" || r.status === "Acknowledged")
  );
  const key = `tablo_staff_order_${employeeId}_${restaurantId}_${tableId}${groupId ? `_${groupId}` : ""}`;

  // Multi-draft persistence: Load draft when switching table or dining group
  useEffect(() => {
    if (!tableId) {
      setCart([]);
      setPending(null);
      return;
    }
    const currentKey = getDraftKey(restaurantId, employeeId, tableId, groupId);
    const oldPending = saved(key);
    setPending(oldPending);
    if (oldPending) {
      setCart(oldPending.lines || []);
    } else {
      try {
        const savedLines = JSON.parse(localStorage.getItem(currentKey) || "[]");
        if (Array.isArray(savedLines)) {
          setCart(savedLines);
        } else {
          setCart([]);
        }
      } catch {
        setCart([]);
      }
    }
    setError("");
    setAuth(false);
    setLoadedDraftKey(key);
  }, [key, restaurantId, employeeId, tableId, groupId]);

  // Persist cart to draft localStorage on change
  useEffect(() => {
    if (mode === "bills-only" || !tableId || pending || loadedDraftKey !== key) return;
    const currentKey = getDraftKey(restaurantId, employeeId, tableId, groupId);
    if (cart.length > 0) {
      localStorage.setItem(currentKey, JSON.stringify(cart));
    } else {
      localStorage.removeItem(currentKey);
    }
  }, [cart, tableId, groupId, restaurantId, employeeId, pending, loadedDraftKey, key, mode]);

  // SignalR real-time updates
  useEffect(() => {
    let disposed = false;
    const connection = new HubConnectionBuilder()
      .withUrl(API_BASE_URL.replace(/\/api\/?$/, "/hubs/order"), {
        accessTokenFactory: () => localStorage.getItem("tablo_token") || "",
      })
      .withAutomaticReconnect()
      .build();
    const refresh = () => {
      for (const queryKey of [
        ["tableBill", restaurantId],
        ["diningGroups", restaurantId],
        ["serviceTables", restaurantId],
        ["orders"],
        ["serviceRequests"],
        ["paymentReports", restaurantId],
      ])
        void cache.invalidateQueries({ queryKey });
    };
    const join = async () => {
      await connection.invoke("JoinRestaurantGroup");
      refresh();
    };
    for (const event of ["BillUpdated", "NewOrder", "OrderStatusUpdated", "NewServiceRequest", "ServiceRequestUpdated"])
      connection.on(event, refresh);
    connection.onreconnected(() => join().catch(() => undefined));
    void connection
      .start()
      .then(() => {
        if (!disposed) return join();
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      void connection.stop();
    };
  }, [restaurantId, cache]);

  const activeGroup = groups.data?.find((g) => g.id === groupId);
  const billSelectionRequired = mode !== "bills-only" && !!groups.data?.length && selectedGroupId === undefined;
  const groupUnavailable = !!groupId && !activeGroup;
  const orderEntryBlocked = billSelectionRequired || groupUnavailable || !groups.data;
  const billDestination = activeGroup ? `Group ${activeGroup.label}` : groupId ? "Selected dining group" : "Whole Table";

  function addCustomLine(lineData: Omit<Line, "lineId">) {
    if (pending || busy) return;
    const identity = staffLineKey(lineData);
    const lineId = crypto.randomUUID();
    setCart((prev) => {
      const idx = prev.findIndex((l) => staffLineKey(l) === identity);
      if (idx !== -1) {
        return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + lineData.quantity } : l));
      }
      return [...prev, { ...lineData, lineId }];
    });
  }

  function updateLineQty(lineId: string, delta: number) {
    if (pending || busy) return;
    setCart((lines) => {
      const target = lines.find((l) => l.lineId === lineId);
      if (!target) return lines;
      const next = target.quantity + delta;
      if (next <= 0) return lines.filter((l) => l.lineId !== lineId);
      return lines.map((l) => (l.lineId === lineId ? { ...l, quantity: next } : l));
    });
  }

  function change(menuItemId: string, delta: number) {
    if (pending || busy) return;
    const item = menu.data?.find((i) => i.id === menuItemId);
    if (!item) return;

    const plain = {menuItemId, name:item.name, quantity:1, price:item.price, releaseState:"Fired" as const, packingIntent:"DineIn" as const};
    if (delta > 0) {
      addCustomLine(plain);
      return;
    }
    const matches = cart.filter(line=>line.menuItemId === menuItemId);
    const target = matches.find(line=>staffLineKey(line)===staffLineKey(plain)) ?? matches.at(-1);
    if (target) updateLineQty(target.lineId, delta);
  }

  function editCookingNote(id: string, note: string, one: boolean) {
    if (pending || busy) return;
    const newId = crypto.randomUUID();
    setCart(lines=>editNote(lines,id,note,one,line=>line.quantity,
      (line,quantity)=>({...line,quantity}),staffLineKey,newId));
  }

  function updateLineCourse(lineId: string, courseName: string) {
    if (pending || busy) return;
    setCart((lines) =>
      lines.map((i) => (i.lineId === lineId ? { ...i, courseName: courseName || undefined } : i)),
    );
  }

  function toggleLineRelease(lineId: string) {
    if (pending || busy) return;
    setCart((lines) =>
      lines.map((i) =>
        i.lineId === lineId ? { ...i, releaseState: i.releaseState === "Held" ? "Fired" : "Held" } : i,
      ),
    );
  }

  function toggleLinePacking(lineId: string) {
    if (pending || busy) return;
    setCart((lines) =>
      lines.map((i) =>
        i.lineId === lineId ? { ...i, packingIntent: i.packingIntent === "Takeaway" ? "DineIn" : "Takeaway" } : i,
      ),
    );
  }

  async function place() {
    if (running.current || !tableId || !cart.length || billSelectionRequired || loadedDraftKey !== key || (!pending && orderEntryBlocked)) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const operation = pending || {
        lines: cart,
        request: {
          operationId: crypto.randomUUID(),
          tableId,
          diningGroupId: groupId || undefined,
          items: cart.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
            releaseState: i.releaseState || "Fired",
            courseName: i.courseName || undefined,
            packingIntent: i.packingIntent || "DineIn",
            specialInstructions: i.specialInstructions || undefined,
            selectedModifiers: i.selectedModifiers?.map((m) => ({
              modifierGroupId: m.modifierGroupId,
              modifierOptionId: m.modifierOptionId,
            })),
          })),
        },
      };
      localStorage.setItem(key, JSON.stringify(operation));
      setPending(operation);
      await submitStaffOrder(restaurantId, operation.request);
      localStorage.removeItem(key);
      const currentDraftKey = getDraftKey(restaurantId, employeeId, tableId, groupId);
      localStorage.removeItem(currentDraftKey);
      setPending(null);
      setCart([]);
      toast.success(`Order placed successfully for Table #${table?.tableNumber}!`);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["orders"] }),
        cache.invalidateQueries({ queryKey: ["tableBill", restaurantId] }),
        cache.invalidateQueries({ queryKey: ["serviceTables", restaurantId] }),
      ]);
    } catch (e) {
      setAuth(e instanceof ServiceDeskError && [401, 403].includes(e.status));
      if (
        clearDefinitivelyFailedOperation(
          localStorage,
          key,
          e instanceof ServiceDeskError ? e.status : undefined,
        )
      )
        setPending(null);
      setError(e instanceof Error ? e.message : "Submission result is unknown. Retry it.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const recentBills = useQuery({
    queryKey: ["recentSettledBills", restaurantId],
    queryFn: () => serviceDeskRequest<RecentSettledBill[]>(restaurantId, "recent-bills?limit=6"),
    enabled: mode === "bills-only" && !tableId && !!restaurantId,
    refetchInterval: 30000,
  });

  // Filtered tables list for the touch-friendly grid
  const filteredTables = useMemo(() => {
    return enrichedTables.filter((t) => {
      const matchesSearch =
        t.tableNumber.toString().includes(tableSearch.trim()) ||
        `Table ${t.tableNumber}`.toLowerCase().includes(tableSearch.toLowerCase().trim());
      if (!matchesSearch) return false;

      if (tableStatusFilter === "available") {
        return t.status ? t.status === "Available" : !t.activeOrdersCount && !t.openBillTotal;
      }
      if (tableStatusFilter === "active") {
        return t.status === "Occupied" || t.status === "Bill Ready" || t.status === "Bill Requested" || !!t.activeOrdersCount;
      }
      if (tableStatusFilter === "drafts") {
        return getTableDraftItemsCount(restaurantId, employeeId, t.id) > 0;
      }
      return true;
    });
  }, [enrichedTables, tableSearch, tableStatusFilter, restaurantId, employeeId]);


  return (
    <section aria-labelledby="service-desk-heading" className="mt-4 rounded-3xl border bg-card p-4 sm:p-6 shadow-xs">
      {!(mode === "bills-only" && !!tableId) && (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
        <div>
          <h2 id="service-desk-heading" className="font-display text-xl sm:text-2xl font-bold">
            {mode === "bills-only" ? "Table Billing & Settlement" : "Staff Order Taking"}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {mode === "bills-only"
              ? canPrintBills ? "Select a table to review bills, collect payments and print receipts." : "Select a table to review bills and record payments."
              : "Select a table to start an order, switch between guest drafts without losing work, and split bills accurately."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer text-xs gap-1.5"
            onClick={() => {
              void cache.invalidateQueries({ queryKey: ["serviceTables", restaurantId] });
              void cache.invalidateQueries({ queryKey: ["tableBill", restaurantId] });
              void cache.invalidateQueries({ queryKey: ["diningGroups", restaurantId] });
            }}
          >
            <RotateCw className="h-3.5 w-3.5" />
            Refresh Floor
          </Button>
        </div>
      </div>
      )}

      {mode !== "bills-only" && <FloorRecovery restaurantId={restaurantId} employeeId={employeeId} />}

      {/* =========================================================================
          SECTION 1: SEARCHABLE TOUCH-FRIENDLY TABLE GRID (When No Table Selected)
          ========================================================================= */}
      {!tableId ? (
        <div className="mt-5 space-y-4">
          {mode === "bills-only" && enrichedTables.some((t) => t.billReadyGroups?.length) && (() => {
            const readyCards = enrichedTables.flatMap((t) => {
              const details = t.billReadyDetails && t.billReadyDetails.length > 0
                ? t.billReadyDetails
                : (t.billReadyGroups ?? []).map((g) => ({
                    diningGroupId: g.diningGroupId,
                    groupLabel: g.groupLabel,
                    billNumber: "",
                    totalAmount: t.openBillTotal ?? 0,
                    remainingAmount: t.openBillTotal ?? 0,
                    orderCount: t.activeOrdersCount ?? 0,
                    itemCount: 0,
                    isGroupBill: Boolean(g.diningGroupId || g.groupLabel),
                  }));
              return details.map((detail) => ({ table: t, detail }));
            });

            return (
              <section className="rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:p-5" aria-labelledby="bills-ready-heading">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 id="bills-ready-heading" className="font-display text-base font-bold">
                      {canPrintBills ? "Bills ready to print" : "Bills ready for settlement"}
                    </h3>
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
                      {readyCards.length} ready
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Click any card to open the bill, print with UPI QR, or collect payment.
                  </p>
                </div>

                <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {readyCards.map(({ table: t, detail }) => {
                    const isGroup = detail.isGroupBill || Boolean(detail.diningGroupId || detail.groupLabel);
                    const groupName = detail.groupLabel ? `Group ${detail.groupLabel}` : "Whole Table";
                    return (
                      <button
                        key={`${t.id}_${detail.diningGroupId ?? "whole"}`}
                        type="button"
                        onClick={() => {
                          setTable(t.id);
                          setGroup(detail.diningGroupId ?? "");
                        }}
                        className="group flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-border/80 bg-card p-4 text-left shadow-xs transition-all hover:border-primary/50 hover:shadow-soft"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display text-base font-black text-foreground">
                              Table #{t.tableNumber}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                                isGroup
                                  ? "border-primary/30 bg-primary/10 text-primary"
                                  : "border-border bg-secondary/70 text-muted-foreground"
                              }`}
                            >
                              {isGroup && <Users className="h-3 w-3" />}
                              {groupName}
                            </span>
                          </div>
                          <span className="font-display text-base font-bold tabular-nums text-foreground">
                            {detail.remainingAmount > 0 ? formatINR(detail.remainingAmount) : detail.totalAmount > 0 ? formatINR(detail.totalAmount) : "Ready"}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            {detail.billNumber && (
                              <span className="font-mono font-semibold text-foreground">{detail.billNumber}</span>
                            )}
                            {(detail.orderCount > 0 || detail.itemCount > 0) && (
                              <span>
                                {detail.billNumber ? "· " : ""}
                                {detail.orderCount > 0 ? `${detail.orderCount} order${detail.orderCount > 1 ? "s" : ""}` : ""}
                                {detail.orderCount > 0 && detail.itemCount > 0 ? " · " : ""}
                                {detail.itemCount > 0 ? `${detail.itemCount} item${detail.itemCount > 1 ? "s" : ""}` : ""}
                              </span>
                            )}
                            {!detail.billNumber && detail.orderCount === 0 && detail.itemCount === 0 && (
                              <span>{isGroup ? "Separate group bill" : "Table bill ready"}</span>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 font-semibold text-primary group-hover:translate-x-0.5 transition-transform">
                            {canPrintBills ? <Printer className="h-3.5 w-3.5" /> : <Receipt className="h-3.5 w-3.5" />}
                            {canPrintBills ? "Print / Settle" : "Settle"}
                            <ArrowRight className="h-3 w-3" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })()}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search tables"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Search table number (e.g. 1, 4, 10)..."
                className="pl-9 text-xs font-medium"
              />
            </div>

            {/* Status Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto text-xs pb-1">
              <button
                type="button"
                onClick={() => setTableStatusFilter("active")}
                className={`cursor-pointer px-3 py-1.5 rounded-full font-semibold border text-xs transition ${
                  tableStatusFilter === "active"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-secondary/40 text-muted-foreground hover:bg-secondary border-border"
                }`}
              >
                {mode === "bills-only" ? "Bill Ready & Active" : "Active / Occupied"} ({enrichedTables.filter((t) => t.status === "Occupied" || t.status === "Bill Ready" || t.status === "Bill Requested" || !!t.activeOrdersCount).length || 0})
              </button>
              <button
                type="button"
                onClick={() => setTableStatusFilter("all")}
                className={`cursor-pointer px-3 py-1.5 rounded-full font-semibold border text-xs transition ${
                  tableStatusFilter === "all"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-secondary/40 text-muted-foreground hover:bg-secondary border-border"
                }`}
              >
                All Tables ({enrichedTables.length || 0})
              </button>
              {mode !== "bills-only" && (
                <button
                  type="button"
                  onClick={() => setTableStatusFilter("available")}
                  className={`cursor-pointer px-3 py-1.5 rounded-full font-semibold border text-xs transition ${
                    tableStatusFilter === "available"
                      ? "bg-success text-success-foreground border-success"
                      : "bg-secondary/40 text-muted-foreground hover:bg-secondary border-border"
                  }`}
                >
                  Available ({enrichedTables.filter((t) => t.status ? t.status === "Available" : !t.activeOrdersCount && !t.openBillTotal).length || 0})
                </button>
              )}
              {mode !== "bills-only" && <button
                type="button"
                onClick={() => setTableStatusFilter("drafts")}
                className={`cursor-pointer px-3 py-1.5 rounded-full font-semibold border text-xs transition ${
                  tableStatusFilter === "drafts"
                    ? "bg-amber-600 text-white border-warning/30"
                    : "bg-secondary/40 text-muted-foreground hover:bg-secondary border-border"
                }`}
              >
                With Drafts ({tables.data?.filter((t) => getTableDraftItemsCount(restaurantId, employeeId, t.id) > 0).length || 0})
              </button>}
            </div>
          </div>

          {/* Table Loading State */}
          {tables.isLoading && (
            <div className="p-12 text-center space-y-3">
              <Loader2 className="h-7 w-7 animate-spin text-primary mx-auto" />
              <p className="text-xs text-muted-foreground">Loading restaurant floor tables...</p>
            </div>
          )}

          {/* Table Error State with Distinct Retry Action */}
          {tables.error && (
            <div className="p-6 rounded-2xl border border-destructive/30 bg-destructive/5 text-center space-y-3">
              <AlertCircle className="h-8 w-8 text-destructive mx-auto" />
              <p role="alert" className="text-sm font-semibold text-destructive">
                {tables.error.message || "Failed to load floor tables."}
              </p>
              <p className="text-xs text-muted-foreground">
                Unable to connect to table status service. Please verify your connection or retry.
              </p>
              <Button size="sm" variant="outline" onClick={() => tables.refetch()} className="text-xs gap-1.5 mt-2">
                <RotateCw className="h-3.5 w-3.5" /> Retry Table Connection
              </Button>
            </div>
          )}

          {/* Empty State */}
          {!tables.isLoading && !tables.error && filteredTables.length === 0 && (
            <div className="p-12 text-center rounded-2xl border border-dashed border-border bg-card space-y-2">
              <p className="text-sm font-semibold text-muted-foreground">No matching tables found.</p>
              <p className="text-xs text-muted-foreground">
                Try clearing your search query or switching your filter category.
              </p>
            </div>
          )}

          {/* Touch-Friendly Table Grid */}
          {!tables.isLoading && !tables.error && filteredTables.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 pt-2">
              {filteredTables.map((t) => {
                const draftCount = mode === "bills-only" ? 0 : getTableDraftItemsCount(restaurantId, employeeId, t.id);
                const isOccupied = t.status === "Occupied" || (t.activeOrdersCount && t.activeOrdersCount > 0);
                const isBillReady = t.status === "Bill Ready";
                const isBillReq = t.status === "Bill Requested";

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTable(t.id);
                      setGroup(mode === "bills-only"
                        ? (t.billReadyGroups?.length === 1 ? t.billReadyGroups[0].diningGroupId ?? "" : "")
                        : undefined);
                    }}
                    className={`flex flex-col justify-between p-4 rounded-2xl border text-left transition-all hover:scale-[1.02] hover:shadow-soft active:scale-[0.99] cursor-pointer ${
                      isBillReady || isBillReq
                        ? "border-warning/30 bg-warning/5 hover:border-warning/30"
                        : isOccupied
                        ? "border-primary/40 bg-primary/5 hover:border-primary"
                        : "border-border bg-card hover:border-border/80"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-display text-2xl font-black text-foreground">
                          #{t.tableNumber}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-bold uppercase ${
                            isBillReq
                              ? "bg-warning/10 text-warning border-warning/30"
                              : isBillReady
                              ? "bg-primary/10 text-primary border-primary/30"
                              : isOccupied
                              ? "bg-primary/15 text-primary border-primary/30"
                              : "bg-success/15 text-success border-success/30"
                          }`}
                        >
                          {isBillReq ? "Bill requested" : isBillReady ? "Bill ready" : isOccupied ? "Occupied" : "Available"}
                        </Badge>
                      </div>

                      <div className="mt-2 text-xs">
                        <span className="font-semibold text-foreground">Table {t.tableNumber}</span>
                        {!t.isActive && <span className="text-destructive ml-1">(Inactive)</span>}
                      </div>

                      {/* Active Order Details */}
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {isBillReq ? (
                          <span className="flex items-center gap-1 font-medium text-warning">
                            <Receipt className="h-3 w-3" />
                            Guest requested the bill
                          </span>
                        ) : isBillReady ? (
                          <span className="flex items-center gap-1 font-medium text-primary">
                            <Receipt className="h-3 w-3" />
                            {t.billReadyGroups && t.billReadyGroups.length > 1
                              ? `${t.billReadyGroups.length} bills ready`
                              : t.billReadyGroups?.[0]?.groupLabel
                                ? `Group ${t.billReadyGroups[0].groupLabel} · ${canPrintBills ? "Ready to print" : "Ready"}`
                                : canPrintBills ? "Ready to print" : "Ready for settlement"}
                          </span>
                        ) : isOccupied ? (
                          <span className="flex items-center gap-1 font-medium text-foreground">
                            <Utensils className="h-3 w-3 text-primary" />
                            {t.activeOrdersCount ? `${t.activeOrdersCount} active order(s)` : "Open bill"}
                            {t.openBillTotal ? ` · ₹${t.openBillTotal}` : ""}
                          </span>
                        ) : (
                          <span>Ready for guests</span>
                        )}
                      </div>
                    </div>

                    {/* Unsent Draft Notification Badge */}
                    {draftCount > 0 && (
                      <div className="mt-3 pt-2 border-t border-border/50">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-warning bg-warning/10 rounded-md px-1.5 py-0.5">
                          <ShoppingBag className="h-3 w-3" /> Draft: {draftCount} item(s)
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {mode === "bills-only" && (
            <section className="rounded-2xl border border-border bg-secondary/20 p-4 sm:p-5" aria-labelledby="recent-bills-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 id="recent-bills-heading" className="font-display text-base font-bold">
                    Recent Bills
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {canOpenOrderHistory
                      ? "Recently settled bills. Click any bill to open Order History & date filters."
                      : "Recently settled table bills."}
                  </p>
                </div>
                {canOpenOrderHistory && (
                  <button
                    type="button"
                    onClick={() => navigate({ to: "/reports", search: { preset: "today" } as any })}
                    className="cursor-pointer inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary transition"
                  >
                    Order History <ArrowRight className="h-3.5 w-3.5 text-primary" />
                  </button>
                )}
              </div>

              {recentBills.isLoading ? (
                <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading recent bills…
                </div>
              ) : !recentBills.data?.length ? (
                <p className="mt-3 text-xs text-muted-foreground">No recently settled bills yet.</p>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {recentBills.data.map((rb) => (
                    <button
                      key={rb.billId}
                      type="button"
                      onClick={() => {
                        if (canOpenOrderHistory) {
                          navigate({
                            to: "/reports",
                            search: {
                              preset: "today",
                              tableId: rb.tableId || undefined,
                            } as any,
                          });
                        } else if (rb.tableId) {
                          setTable(rb.tableId);
                          setGroup("");
                        }
                      }}
                      className="group flex cursor-pointer flex-col justify-between gap-2.5 rounded-2xl border border-border/80 bg-card p-3.5 text-left transition-all hover:border-primary/40 hover:shadow-soft"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display text-sm font-bold text-foreground">
                            Table #{rb.tableNumber}
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            rb.groupLabel
                              ? "border-primary/30 bg-primary/10 text-primary"
                              : "border-border bg-secondary/70 text-muted-foreground"
                          }`}>
                            {rb.groupLabel ? `Group ${rb.groupLabel}` : "Whole Table"}
                          </span>
                        </div>
                        <span className="font-display text-sm font-bold tabular-nums text-foreground">
                          {formatINR(rb.totalAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                        <span>
                          <span className="font-mono font-semibold text-foreground">{rb.billNumber}</span>
                          {" · "}
                          {rb.paymentMethod}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-primary">
                          {canOpenOrderHistory ? "View Orders" : "View Receipt"}
                          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        /* =========================================================================
            SECTION 2: SELECTED TABLE WORKSPACE & MULTI-DRAFT ORDER ENTRY
            ========================================================================= */
        <div className="space-y-4">
          {/* Minimal Top Bar: slim navigation & group tabs in bills-only mode, full banner in order mode */}
          {mode === "bills-only" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-secondary/20 px-4 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTable("");
                    setGroup(undefined);
                  }}
                  className="cursor-pointer gap-1.5 text-xs font-semibold bg-background"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Switch Table
                </Button>
                <span className="h-4 w-px bg-border mx-1 hidden sm:inline-block" />
                <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
                  {(() => {
                    const wholeDetail = table?.billReadyDetails?.find((d) => !d.diningGroupId);
                    const wholeReady = Boolean(wholeDetail || table?.billReadyGroups?.some((g) => !g.diningGroupId));
                    return (
                      <button
                        type="button"
                        onClick={() => setGroup("")}
                        aria-pressed={!groupId && !billSelectionRequired}
                        className={`cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-semibold border text-xs transition shrink-0 ${
                          !groupId && !billSelectionRequired
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-card text-muted-foreground hover:bg-secondary border-border"
                        }`}
                      >
                        {wholeReady && <span className={`h-1.5 w-1.5 rounded-full ${!groupId && !billSelectionRequired ? "bg-white" : "bg-emerald-500"}`} />}
                        Whole Table
                        {wholeDetail && wholeDetail.remainingAmount > 0 && (
                          <span className="opacity-85 tabular-nums">· {formatINR(wholeDetail.remainingAmount)}</span>
                        )}
                      </button>
                    );
                  })()}
                  {groups.data?.map((g) => {
                    const gDetail = table?.billReadyDetails?.find((d) => d.diningGroupId === g.id);
                    const gReady = Boolean(gDetail || table?.billReadyGroups?.some((bg) => bg.diningGroupId === g.id));
                    const isSelected = groupId === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setGroup(g.id)}
                        aria-pressed={isSelected}
                        className={`cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-semibold border text-xs transition shrink-0 ${
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-card text-muted-foreground hover:bg-secondary border-border"
                        }`}
                      >
                        {gReady && <span className={`h-1.5 w-1.5 rounded-full ${isSelected ? "bg-white" : "bg-emerald-500"}`} />}
                        Group {g.label}
                        {gDetail && gDetail.remainingAmount > 0 && (
                          <span className="opacity-85 tabular-nums">· {formatINR(gDetail.remainingAmount)}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="cursor-pointer text-xs font-semibold gap-1.5 bg-background"
                  onClick={() => {
                    void cache.invalidateQueries({ queryKey: ["serviceTables", restaurantId] });
                    void cache.invalidateQueries({ queryKey: ["tableBill", restaurantId] });
                    void cache.invalidateQueries({ queryKey: ["diningGroups", restaurantId] });
                  }}
                >
                  <RotateCw className="h-3.5 w-3.5" /> Refresh
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsSplitBillModalOpen(true)}
                  disabled={!review.data?.openBills?.length || !review.data.openBills.some((b) => b.totalAmount > 0)}
                  className="cursor-pointer text-xs font-semibold gap-1.5 bg-background"
                >
                  <Split className="h-3.5 w-3.5 text-primary" /> Split Bill
                </Button>
              </div>
            </div>
          ) : (
          <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:p-5 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTable("");
                    setGroup(undefined);
                  }}
                  className="cursor-pointer gap-1.5 text-xs font-semibold bg-background"
                >
                  <ArrowLeft className="h-4 w-4" /> Switch Table
                </Button>

                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-lg font-black font-display text-foreground">
                      Table #{table?.tableNumber}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-bold uppercase ${
                        table?.status === "Bill Requested"
                          ? "bg-warning/10 text-warning border-warning/30"
                          : table?.status === "Occupied"
                          ? "bg-primary/15 text-primary border-primary/30"
                          : "bg-success/15 text-success border-success/30"
                      }`}
                    >
                      {table?.status || "Active"}
                    </Badge>
                    {activeGroup && (
                      <Badge variant="outline" className="text-[10px] font-bold bg-primary/10 text-primary border-primary/30">
                        Dining Group {activeGroup.label}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Ordering for: <span className="font-semibold text-foreground">{billSelectionRequired ? "Choose a bill" : billDestination}</span>
                  </p>
                </div>
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {!billSelectionRequired && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={partyCodeBusy || groupUnavailable}
                      className="cursor-pointer text-xs font-semibold bg-background"
                      onClick={async () => {
                        setPartyCodeBusy(true);
                        try {
                          const result = await serviceDeskRequest<{ code: string }>(restaurantId,
                            `tables/${tableId}/party-code${groupId ? `?diningGroupId=${groupId}` : ""}`, {});
                          setPartyCode(result.code);
                        } catch (error) { toast.error(error instanceof Error ? error.message : "Could not create a party code."); }
                        finally { setPartyCodeBusy(false); }
                      }}
                    >
                      {partyCodeBusy ? "Creating code…" : "Customer party code"}
                    </Button>
                    {partyCode && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-background px-3 py-1 text-xs">
                        Code: <strong className="font-mono tracking-widest text-primary">{partyCode}</strong>
                      </span>
                    )}
                  </>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsNewGroupModalOpen(true)}
                  className="cursor-pointer text-xs font-semibold gap-1.5 bg-background"
                >
                  <Plus className="h-3.5 w-3.5 text-primary" /> New Dining Group
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsSplitBillModalOpen(true)}
                  disabled={!review.data?.openBills?.length || !review.data.openBills.some((b) => b.totalAmount > 0)}
                  className="cursor-pointer text-xs font-semibold gap-1.5 bg-background"
                >
                  <Split className="h-3.5 w-3.5 text-primary" /> Split Bill
                </Button>
              </div>
            </div>

            {/* Dining Groups Selector Tabs */}
            <div className="mt-3.5 flex items-center gap-2 overflow-x-auto border-t border-primary/15 pt-3 text-xs">
              <span className="text-muted-foreground font-semibold flex items-center gap-1 mr-1 text-[11px] uppercase tracking-wider shrink-0">
                <Users className="h-3.5 w-3.5" /> Bill:
              </span>
              {(() => {
                const wholeDetail = table?.billReadyDetails?.find((d) => !d.diningGroupId);
                const wholeReady = Boolean(wholeDetail || table?.billReadyGroups?.some((g) => !g.diningGroupId));
                return (
                  <button
                    type="button"
                    onClick={() => setGroup("")}
                    aria-pressed={!groupId && !billSelectionRequired}
                    className={`cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold border text-xs transition shrink-0 ${
                      !groupId && !billSelectionRequired
                        ? "bg-primary text-primary-foreground border-primary shadow-xs"
                        : "bg-card text-muted-foreground hover:bg-secondary border-border"
                    }`}
                  >
                    {wholeReady && <span className={`h-1.5 w-1.5 rounded-full ${!groupId && !billSelectionRequired ? "bg-white" : "bg-emerald-500"}`} />}
                    Whole Table
                    {wholeDetail && wholeDetail.remainingAmount > 0 && (
                      <span className="opacity-85 tabular-nums">· {formatINR(wholeDetail.remainingAmount)}</span>
                    )}
                  </button>
                );
              })()}
              {groups.data?.map((g) => {
                const gDetail = table?.billReadyDetails?.find((d) => d.diningGroupId === g.id);
                const gReady = Boolean(gDetail || table?.billReadyGroups?.some((bg) => bg.diningGroupId === g.id));
                const isSelected = groupId === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGroup(g.id)}
                    aria-pressed={isSelected}
                    className={`cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold border text-xs transition shrink-0 ${
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary shadow-xs"
                        : "bg-card text-muted-foreground hover:bg-secondary border-border"
                    }`}
                  >
                    {gReady && <span className={`h-1.5 w-1.5 rounded-full ${isSelected ? "bg-white" : "bg-emerald-500"}`} />}
                    Group {g.label}
                    {gDetail && gDetail.remainingAmount > 0 && (
                      <span className="opacity-85 tabular-nums">· {formatINR(gDetail.remainingAmount)}</span>
                    )}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setIsNewGroupModalOpen(true)}
                className="cursor-pointer px-2.5 py-1.5 rounded-xl border border-dashed border-primary/50 text-primary text-xs font-semibold hover:bg-primary/5 transition flex items-center gap-1 shrink-0"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
          </div>
          )}

          {/* Guest Bill Request Banner (Waiter Action Required) */}
          {activeBillReq && (
            <div className="rounded-2xl border border-warning/30 bg-warning/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="rounded-full bg-warning/10 p-2 text-warning shrink-0">
                  <Receipt className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-display font-bold text-sm text-warning flex items-center gap-2">
                    Guest Requested the Bill
                    <span className="rounded-full bg-warning/5 px-2 py-0.5 text-[10px] font-semibold text-warning">
                      Action Required
                    </span>
                  </p>
                  <p className="text-xs text-warning mt-0.5">
                    Customer at Table #{table?.tableNumber} requested the check. Confirm food is served, then close the bill to forward it to Cashier & Admin for settlement.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  disabled={closingBillReqId === activeBillReq.id}
                  onClick={() => handleCloseBillAndSendToCashier(activeBillReq.id, table?.tableNumber)}
                  className="cursor-pointer bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-sm gap-1.5"
                >
                  {closingBillReqId === activeBillReq.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {mode === "bills-only" ? "Accept & Open for Cashier" : "Close Bill & Send to Cashier"}
                </Button>
              </div>
            </div>
          )}

          {/* Layout: Order Entry Workspace (Menu + Current Cart) */}
          <div className={`mt-3 grid gap-6 ${mode === "all" ? "xl:grid-cols-2" : mode === "order-only" ? "min-w-0" : ""}`}>
            {mode !== "bills-only" && (
            <div className={`grid min-w-0 items-start gap-5 ${mode === "order-only" ? "xl:grid-cols-[minmax(0,1fr)_360px]" : ""}`}><div className="min-w-0">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm">
                  Add Items · Table {table?.tableNumber}
                  {activeGroup ? ` (Group ${activeGroup.label})` : ""}
                </h3>
                {cart.length > 0 && (
                  <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20">
                    Draft Autosaved ({cart.reduce((s, i) => s + i.quantity, 0)} items)
                  </Badge>
                )}
              </div>

              {billSelectionRequired && (
                <div className="mt-2 rounded-xl bg-warning/10 border border-warning/30 p-2.5 text-xs text-warning">
                  Choose Whole Table or a dining group above to add items to its bill.
                </div>
              )}
              {groupUnavailable && groups.data && (
                <p role="alert" className="mt-2 text-xs text-destructive">
                  This dining group is no longer available. Choose Whole Table or an active group.
                </p>
              )}
              {groups.isError && !groups.data && (
                <Button variant="outline" size="sm" onClick={() => groups.refetch()}>
                  Could not load dining groups. Retry
                </Button>
              )}

              <div className="relative my-3">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  aria-label="Search menu"
                  className="pl-9 text-xs"
                  value={search}
                  placeholder="Search menu items or categories..."
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div role="group" aria-label="Menu categories" className="mb-3 flex max-w-full gap-2 overflow-x-auto pb-1">
                <button type="button" aria-pressed={!search} onClick={() => setSearch("")} className="shrink-0 rounded-lg border bg-background px-3 py-2 text-xs font-medium">All items</button>
                {[...new Set(menu.data?.map((item) => item.category) ?? [])].filter(Boolean).map((category) => <button key={category} type="button" aria-pressed={search === category} onClick={() => setSearch(category)} className={`shrink-0 rounded-lg border px-3 py-2 text-xs font-medium ${search === category ? "border-primary bg-primary-soft text-primary" : "bg-background text-muted-foreground"}`}>{category}</button>)}
              </div>
              {cart.length > 0 && <button type="button" className="mb-3 w-full rounded-lg border border-primary/30 bg-primary-soft px-3 py-2 text-sm font-medium text-primary" onClick={() => document.getElementById("staff-order-draft")?.scrollIntoView({ block: "start" })}>Review draft · {cart.reduce((total, item) => total + item.quantity, 0)} items</button>}
              {menu.data && !menu.data.some((item) => item.available && `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase())) && <p role="status" className="py-6 text-center text-sm text-muted-foreground">No available items match your search.</p>}
              {menu.isLoading && <p className="text-xs text-muted-foreground">Loading menu items…</p>}
              {menu.error && <p role="alert" className="text-xs text-destructive">{menu.error.message}</p>}

              {/* Menu Items List */}
              <div className="space-y-2 pr-1 xl:max-h-[65dvh] xl:overflow-y-auto">
                {menu.data
                  ?.filter(
                    (i) =>
                      i.available &&
                      `${i.name} ${i.category}`.toLowerCase().includes(search.toLowerCase()),
                  )
                  .map((i) => {
                    const quantity = cart.filter((l) => l.menuItemId === i.id).reduce((s, l) => s + l.quantity, 0);
                    const hasModifiers = i.modifierGroups && i.modifierGroups.length > 0;
                    return (
                      <div
                        key={i.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 hover:border-primary/40 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            disabled={!table?.isActive || orderEntryBlocked || busy || !!pending}
                            onClick={() => (hasModifiers ? setCustomizingItem(i) : change(i.id, 1))}
                            aria-label={hasModifiers ? `Customize ${i.name}` : `Add ${i.name}`}
                            title={hasModifiers ? `Click to customize ${i.name}` : `Click to add ${i.name}`}
                            className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-muted border border-border/50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 hover:ring-2 hover:ring-primary/50 transition"
                          >
                            <img
                              src={i.image || imageFor(i.name)}
                              alt={i.name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                              onError={(e) => {
                                const target = e.currentTarget as HTMLImageElement;
                                const fallback = imageFor(i.name);
                                if (target.src !== fallback) {
                                  target.src = fallback;
                                }
                              }}
                            />
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-xs text-foreground truncate">{i.name}</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {i.category} · {formatINR(i.price)}
                              {hasModifiers && <span className="ml-1 text-primary font-medium">(Customizable)</span>}
                            </p>
                            {!hasModifiers && <button type="button" disabled={!table?.isActive || orderEntryBlocked || busy || !!pending}
                              aria-label={`Add ${i.name} with a cooking note`} onClick={()=>setCustomizingItem(i)}
                              className="py-1 text-xs font-semibold text-primary disabled:opacity-50">Add with note</button>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {hasModifiers ? (
                            <>
                              {quantity > 0 && (
                                <button
                                  aria-label={`Remove ${i.name}`}
                                  className={button}
                                  disabled={busy || !!pending}
                                  onClick={() => change(i.id, -1)}
                                >
                                  −
                                </button>
                              )}
                              {quantity > 0 && <span className="text-xs font-bold text-primary">{quantity}</span>}
                              <button
                                type="button"
                                aria-label={`Customize ${i.name}`}
                                className="rounded-full border border-primary/50 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20 transition"
                                disabled={!table?.isActive || orderEntryBlocked || busy || !!pending}
                                onClick={() => setCustomizingItem(i)}
                              >
                                {quantity > 0 ? "+ Add another" : "+ Customize"}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                aria-label={`Remove ${i.name}`}
                                className={button}
                                disabled={!quantity || busy || !!pending}
                                onClick={() => change(i.id, -1)}
                              >
                                −
                              </button>
                              <span className="text-xs font-semibold min-w-4 text-center">{quantity}</span>
                              <button
                                aria-label={`Add ${i.name}`}
                                className={button}
                                disabled={!table?.isActive || orderEntryBlocked || busy || !!pending}
                                onClick={() => change(i.id, 1)}
                              >
                                +
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>

              </div><aside aria-label="Current order draft" className="min-w-0 rounded-xl border bg-background p-3 xl:sticky xl:top-4">
              {!cart.length && <div className="px-3 py-8 text-center"><ShoppingBag className="mx-auto mb-3 size-6 text-muted-foreground" /><h3 className="text-sm font-semibold">Start an order</h3><p className="mt-1 text-xs text-muted-foreground">Select items from the menu. Customisations and cooking notes stay with each portion.</p></div>}
              {/* Current Unsent Draft Cart */}
              {!!cart.length && (
                <div id="staff-order-draft" className="scroll-mt-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-border/60 pb-2">
                    <p className="font-bold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <ShoppingBag className="h-3.5 w-3.5 text-primary" />
                      Current Draft ({cart.reduce((s, i) => s + i.quantity, 0)} items)
                    </p>
                    <button
                      type="button"
                      onClick={() => setCart([])}
                      className="text-[11px] text-destructive hover:underline"
                    >
                      Clear Draft
                    </button>
                  </div>

                  {cart.map((i) => {
                    const menuItem = menu.data?.find((m) => m.id === i.menuItemId);
                    const itemImg = menuItem?.image || imageFor(i.name);
                    return (
                      <div key={i.lineId} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <img
                            src={itemImg}
                            alt=""
                            className="h-9 w-9 shrink-0 rounded-lg object-cover bg-muted border border-border/40"
                            onError={(e) => {
                              const target = e.currentTarget as HTMLImageElement;
                              const fallback = imageFor(i.name);
                              if (target.src !== fallback) {
                                target.src = fallback;
                              }
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-foreground">{i.quantity} × {i.name}</span>
                              <span className="text-muted-foreground">({formatINR(i.price * i.quantity)})</span>
                            </div>
                            {i.selectedModifiers && i.selectedModifiers.length > 0 && (
                              <div className="mt-0.5 flex flex-wrap gap-1">
                                {i.selectedModifiers.map((m, idx) => (
                                  <span key={idx} className="rounded bg-secondary/80 px-1.5 py-0.2 text-[10px] text-muted-foreground">
                                    {m.optionName}{m.priceDelta > 0 ? ` (+${formatINR(m.priceDelta)})` : ""}
                                  </span>
                                ))}
                              </div>
                            )}
                            <CookingNoteEditor name={i.name} note={i.specialInstructions} quantity={i.quantity} disabled={busy || !!pending}
                              save={(note,one)=>editCookingNote(i.lineId,note,one)} />
                            {i.specialInstructions && (
                              <p className="mt-0.5 text-xs break-words italic text-muted-foreground">“{i.specialInstructions}”</p>
                            )}
                          </div>
                        </div>
                      <div className="flex w-full flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Decrease ${i.name}`}
                          className="rounded border px-2 py-0.5 text-[11px] hover:bg-secondary"
                          disabled={busy || !!pending}
                          onClick={() => updateLineQty(i.lineId, -1)}
                        >
                          −
                        </button>
                        <button
                          type="button"
                          aria-label={`Increase ${i.name}`}
                          className="rounded border px-2 py-0.5 text-[11px] hover:bg-secondary"
                          disabled={busy || !!pending}
                          onClick={() => updateLineQty(i.lineId, 1)}
                        >
                          +
                        </button>
                        <select
                          aria-label={`Course for ${i.name}`}
                          className="rounded border bg-background px-2 py-1 text-[11px]"
                          value={i.courseName || ""}
                          disabled={busy || !!pending}
                          onChange={(e) => updateLineCourse(i.lineId, e.target.value)}
                        >
                          <option value="">No Course</option>
                          <option value="Starters">Starters</option>
                          <option value="Mains">Mains</option>
                          <option value="Desserts">Desserts</option>
                          <option value="Beverages">Beverages</option>
                        </select>
                        <button
                          type="button"
                          aria-label={`Toggle Hold/Fire for ${i.name}`}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            i.releaseState === "Held"
                              ? "bg-warning/10 text-warning border border-warning/30"
                              : "bg-primary/10 text-primary border border-primary/30"
                          }`}
                          disabled={busy || !!pending}
                          onClick={() => toggleLineRelease(i.lineId)}
                        >
                          {i.releaseState === "Held" ? "Hold ⏸" : "Fire 🔥"}
                        </button>
                        <button
                          type="button"
                          aria-label={`Toggle Packing Intent for ${i.name}`}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            i.packingIntent === "Takeaway"
                              ? "bg-primary/10 text-primary border border-primary/30"
                              : "bg-muted text-muted-foreground border"
                          }`}
                          disabled={busy || !!pending}
                          onClick={() => toggleLinePacking(i.lineId)}
                        >
                          {i.packingIntent === "Takeaway" ? "Takeaway 🛍️" : "Dine-In 🍽️"}
                        </button>
                      </div>
                    </div>
                  );
                })}

                  <div className="pt-1 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">Estimated Subtotal:</span>
                    <span className="font-bold text-foreground">
                      {formatINR(cart.reduce((sum, i) => sum + i.price * i.quantity, 0))}
                    </span>
                  </div>
                </div>
              )}

              {pending && (
                <p className="mt-3 text-xs text-warning bg-warning/10 rounded-lg p-2 border border-warning/30">
                  Submission awaiting confirmation. Retry before editing.
                </p>
              )}

              <button
                className={`${button} mt-4 w-full bg-primary text-primary-foreground font-bold shadow-soft hover:bg-primary/95 transition`}
                disabled={busy || !cart.length || billSelectionRequired || loadedDraftKey !== key || (!pending && (!table?.isActive || orderEntryBlocked))}
                onClick={() => void place()}
              >
                {busy ? "Sending Order…" : pending ? `Retry submission · ${billDestination}` : billSelectionRequired ? "Choose a bill to send items" : `Send to kitchen · Table ${table?.tableNumber} · ${billDestination}`}
              </button>

              {error && (
                <p role="alert" className="mt-3 text-xs font-semibold text-destructive">
                  {error}
                </p>
              )}
            </aside></div>

            )}
            {/* Existing Submitted Table Visits & Billing */}
            {mode !== "order-only" && (review.isPending ? (
              <p role="status" className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Loading bills…</p>
            ) : review.isError ? (
              <div role="alert" className="rounded-xl border p-6 text-sm">
                <p>Could not load bills.</p>
                <button type="button" className={`${button} mt-3`} onClick={() => void review.refetch()}>Retry loading bills</button>
              </div>
            ) : (
              <FloorBills
                key={`${tableId}_${groupId}`}
                restaurantId={restaurantId}
                employeeId={employeeId}
                tableId={tableId}
                groupId={groupId}
                review={review.data}
                tables={tables.data || []}
                onTransferred={setTable}
                billingOnly={mode === "bills-only"}
              />
            ))}
          </div>
        </div>
      )}

      {/* Staff Customization Modal */}
      {customizingItem && (
        <StaffCustomizationModal
          item={customizingItem}
          onClose={() => setCustomizingItem(null)}
          onAdd={addCustomLine}
        />
      )}

      {/* New Dining Group Modal */}
      <NewDiningGroupModal
        open={isNewGroupModalOpen}
        onOpenChange={setIsNewGroupModalOpen}
        tableNumber={table?.tableNumber || 1}
        existingLabels={(groups.data || []).map((g) => g.label)}
        onSubmit={async (label, operationId, guestCount) => {
          try {
            const created = await createDiningGroup(restaurantId, tableId, label, operationId, guestCount);
            toast.success(`Dining Group ${created.label} created!`);
            await cache.invalidateQueries({ queryKey: ["diningGroups", restaurantId, tableId] });
            setGroup(created.id);
            setIsNewGroupModalOpen(false);
          } catch (err: any) {
            toast.error(err.message || "Failed to create dining group");
          }
        }}
      />

      {/* Split Bill Modal */}
      <SplitBillModal
        open={isSplitBillModalOpen}
        onOpenChange={setIsSplitBillModalOpen}
        tableNumber={table?.tableNumber || 1}
        bill={review.data?.openBills?.[0] || review.data?.openBill || null}
        onSplitComplete={async () => {
          setIsSplitBillModalOpen(false);
          await Promise.all([
            cache.invalidateQueries({ queryKey: ["tableBill", restaurantId] }),
            cache.invalidateQueries({ queryKey: ["serviceTables", restaurantId] }),
          ]);
        }}
        restaurantId={restaurantId}
      />
    </section>
  );
}

/* ==========================================================================
   MODAL 1: NEW DINING GROUP MODAL
   ========================================================================== */
function NewDiningGroupModal({
  open,
  onOpenChange,
  tableNumber,
  existingLabels,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tableNumber: number;
  existingLabels: string[];
  onSubmit: (label: string, operationId: string, guestCount?: number) => Promise<void>;
}) {
  const nextDefault = useMemo(() => {
    for (let i = 1; i <= 9; i++) {
      if (!existingLabels.includes(String(i))) return String(i);
    }
    return "";
  }, [existingLabels]);

  const [label, setLabel] = useState(nextDefault);
  const [guestCount, setGuestCount] = useState("2");
  const [busy, setBusy] = useState(false);
  const pendingCreation = useRef<{ label: string; guestCount: number; operationId: string } | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setLabel(nextDefault);
      pendingCreation.current = null;
    }
    wasOpen.current = open;
  }, [nextDefault, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedLabel = label.trim().toUpperCase();
    if (busy || !/^[1-9]$/.test(normalizedLabel)) return;
    if (pendingCreation.current?.label !== normalizedLabel || pendingCreation.current?.guestCount !== Number(guestCount)) {
      pendingCreation.current = { label: normalizedLabel, guestCount: Number(guestCount), operationId: crypto.randomUUID() };
    }
    setBusy(true);
    try {
      await onSubmit(normalizedLabel, pendingCreation.current.operationId, Number(guestCount));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-base font-bold">
            Start New Dining Group · Table {tableNumber}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Creates an independent dining session and separate bill for guests sharing Table {tableNumber}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2 text-xs">
          <label className="grid gap-2 font-semibold">Guests in this group
            <Input type="number" min="1" max="100" required disabled={busy} value={guestCount} onChange={event => setGuestCount(event.target.value)} />
          </label>
          <div>
            <label className="font-semibold text-foreground">Group number (1–9)</label>
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              type="number"
              min="1"
              max="9"
              step="1"
              inputMode="numeric"
              placeholder="1–9"
              disabled={busy}
              required
              className="mt-1 text-xs"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              {nextDefault ? "Choose an available number from 1 to 9." : "All nine group numbers are in use. Finish an existing visit before starting another group."}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Existing groups on this table: {existingLabels.length > 0 ? existingLabels.join(", ") : "None"}
            </p>
          </div>

          <DialogFooter className="pt-2">
            <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button disabled={busy || !label.trim()} type="submit">
              {busy ? "Creating…" : "Create Group"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ==========================================================================
   MODAL 2: SPLIT BILL MODAL (Item Split & Amount Split with Exact Paise Balance)
   ========================================================================== */
function SplitBillModal({
  open,
  onOpenChange,
  tableNumber,
  bill,
  onSplitComplete,
  restaurantId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tableNumber: number;
  bill: TableBill | null;
  onSplitComplete: () => Promise<void>;
  restaurantId: string;
}) {
  const [splitTab, setSplitTab] = useState<"item" | "amount">("item");
  const [itemAllocations, setItemAllocations] = useState<Record<string, number>>({});
  const [amountWays, setAmountWays] = useState<number>(2);
  const [customAmounts, setCustomAmounts] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  // Extract all distinct line items from bill's orders
  const allItems = useMemo(() => {
    if (!bill) return [];
    const list: { id: string; name: string; quantity: number; unitPrice: number }[] = [];
    for (const ord of bill.orders || []) {
      if (["cancelled", "rejected"].includes((ord.status ?? "").toLowerCase())) continue;
      for (const it of ord.items || []) {
        const remaining = it.quantity - (it.cancelledQuantity ?? 0);
        if (it.isCancelled || remaining <= 0) continue;
        list.push({
          id: it.id,
          name: it.name,
          quantity: remaining,
          unitPrice: it.unitPrice,
        });
      }
    }
    return list;
  }, [bill]);

  const totalBillAmount = bill?.totalAmount || 0;

  // Initialize allocations and equal amount shares
  useEffect(() => {
    if (!bill) return;
    setItemAllocations({});
    // Default 2-way split
    const share1 = Math.round((totalBillAmount / 2) * 100) / 100;
    const share2 = Math.round((totalBillAmount - share1) * 100) / 100;
    setCustomAmounts([share1, share2]);
  }, [bill, totalBillAmount]);

  const handleWaysChange = (ways: number) => {
    setAmountWays(ways);
    const baseShare = Math.floor((totalBillAmount / ways) * 100) / 100;
    const amounts: number[] = Array(ways).fill(baseShare);
    const sum = amounts.reduce((a, b) => a + b, 0);
    const remainder = Math.round((totalBillAmount - sum) * 100) / 100;
    // Allocate paise remainder to first share
    amounts[0] = Math.round((amounts[0] + remainder) * 100) / 100;
    setCustomAmounts(amounts);
  };

  // The server allocates the recorded taxes per order and rate, including exempt items.
  const splitItems = useMemo(() => {
    const kept: Record<string, number> = {};
    const moved: Record<string, number> = {};
    for (const item of allItems) {
      const quantity = itemAllocations[item.id] ?? 0;
      if (quantity > 0) moved[item.id] = quantity;
      if (quantity < item.quantity) kept[item.id] = item.quantity - quantity;
    }
    return Object.keys(kept).length && Object.keys(moved).length ? [kept, moved] : null;
  }, [allItems, itemAllocations]);
  const preview = useQuery({
    queryKey: ["item-split", restaurantId, bill?.id, bill?.revision, splitItems],
    enabled: open && splitTab === "item" && !!bill && !!splitItems,
    queryFn: () => getBillSplitPreview(restaurantId, bill!.id, {
      operationId: crypto.randomUUID(), expectedRevision: bill!.revision, items: splitItems!,
    }),
    retry: false,
  });
  const [firstShare, secondShare] = preview.data ?? [];
  const shareAmount = (value?: number) => value === undefined ? "—" : formatINR(value);

  // Calculations for Amount Split
  const totalAllocatedAmount = customAmounts.reduce((a, b) => a + (Number(b) || 0), 0);
  const unallocatedAmount = Math.round((totalBillAmount - totalAllocatedAmount) * 100) / 100;
  const isAmountBalanced = Math.abs(unallocatedAmount) < 0.01;

  const handleExecuteSplit = async () => {
    if (!bill) return;
    setBusy(true);
    try {
      if (splitTab === "item") {
        if (!splitItems || !secondShare || preview.isError) return;
        await splitTableBill(restaurantId, bill.id, {
          operationId: crypto.randomUUID(),
          expectedRevision: bill.revision,
          items: splitItems,
        });
      } else {
        if (!isAmountBalanced) {
          toast.error(`Please balance all shares. Unallocated: ₹${unallocatedAmount.toFixed(2)}`);
          return;
        }

        await splitTableBill(restaurantId, bill.id, {
          operationId: crypto.randomUUID(),
          expectedRevision: bill.revision,
          amounts: customAmounts,
        });
      }
      toast.success("Bill split executed successfully!");
      await onSplitComplete();
    } catch (err: any) {
      toast.error(err.message || "Failed to split bill");
    } finally {
      setBusy(false);
    }
  };

  if (!bill) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="text-left">
          <DialogTitle className="text-base font-bold flex items-center justify-between">
            <span>Split Bill · Table #{tableNumber}</span>
            <Badge variant="outline" className="text-xs font-mono font-bold text-primary">
              Total: {formatINR(totalBillAmount)}
            </Badge>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Divide charges accurately down to the paise by moving items or dividing the total amount.
          </DialogDescription>
        </DialogHeader>

        {/* Tab Buttons */}
        <div className="flex border-b border-border text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSplitTab("item")}
            className={`py-2 px-4 border-b-2 transition ${
              splitTab === "item"
                ? "border-primary text-primary font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Item / Quantity Split
          </button>
          <button
            type="button"
            onClick={() => setSplitTab("amount")}
            className={`py-2 px-4 border-b-2 transition ${
              splitTab === "amount"
                ? "border-primary text-primary font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Equal / Amount Split
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-3 space-y-4 text-xs">
          {splitTab === "item" ? (
            <div className="space-y-3">
              <p className="text-[11px] text-muted-foreground">
                Move items to <strong>Bill 2 (New Split)</strong>. Any unallocated items stay on <strong>Bill 1 (Original)</strong>.
              </p>

              <div className="rounded-xl border border-border divide-y divide-border overflow-hidden">
                {allItems.map((it) => {
                  const moved = itemAllocations[it.id] || 0;
                  return (
                    <div key={it.id} className="p-2.5 flex items-center justify-between gap-3 bg-card">
                      <div>
                        <p className="font-semibold">{it.name}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {formatINR(it.unitPrice)} each · Total ordered: {it.quantity}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-muted-foreground">Move to Bill 2:</span>
                        <div className="flex items-center border rounded-lg px-2 py-0.5 bg-background">
                          <button
                            type="button"
                            disabled={moved <= 0}
                            onClick={() =>
                              setItemAllocations((prev) => ({
                                ...prev,
                                [it.id]: Math.max(0, moved - 1),
                              }))
                            }
                            className="px-1 font-bold disabled:opacity-40"
                          >
                            −
                          </button>
                          <span className="font-bold px-2">{moved}</span>
                          <button
                            type="button"
                            disabled={moved >= it.quantity}
                            onClick={() =>
                              setItemAllocations((prev) => ({
                                ...prev,
                                [it.id]: Math.min(it.quantity, moved + 1),
                              }))
                            }
                            className="px-1 font-bold disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live Preview Comparison Cards */}
              {preview.isError && <p role="alert" className="text-sm text-destructive">{preview.error.message}</p>}
              {!splitItems && <p className="text-xs text-muted-foreground">Keep at least one item on each bill.</p>}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-xl border border-border bg-secondary/30 p-3 space-y-1">
                  <span className="font-bold text-[11px] text-foreground">Bill 1 (Original Party)</span>
                  <div className="text-xs space-y-0.5 text-muted-foreground">
                    <p>Remaining: <strong className="text-foreground">{shareAmount(firstShare?.totalAmount)}</strong></p>
                  </div>
                </div>

                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-1">
                  <span className="font-bold text-[11px] text-primary">Bill 2 (New Split Party)</span>
                  <div className="text-xs space-y-0.5 text-muted-foreground">
                    <p>Subtotal: {shareAmount(secondShare?.subtotal)}</p>
                    <p>GST: {shareAmount(secondShare?.tax)}</p>
                    <p className="font-bold text-foreground">Total: {shareAmount(secondShare?.totalAmount)}</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-xs">Equal Division Presets:</span>
                <div className="flex items-center gap-1.5">
                  {[2, 3, 4, 5].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => handleWaysChange(w)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                        amountWays === w
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-secondary/50 border-border text-foreground"
                      }`}
                    >
                      {w} Ways
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {customAmounts.map((amt, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl border bg-card gap-3">
                    <span className="font-semibold text-xs">Bill Share #{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <span className="text-muted-foreground text-xs font-semibold">₹</span>
                      <Input
                        type="number"
                        step="0.01"
                        value={amt}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          setCustomAmounts((prev) => prev.map((v, i) => (i === idx ? val : v)));
                        }}
                        className="w-28 text-xs font-mono font-bold"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Exact Paise Unallocated Balance Tracker */}
              <div
                className={`p-3 rounded-xl border flex items-center justify-between text-xs font-semibold ${
                  isAmountBalanced
                    ? "bg-success/10 border-success/30 text-success"
                    : "bg-warning/10 border-warning/30 text-warning"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {isAmountBalanced ? (
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-warning" />
                  )}
                  {isAmountBalanced ? "All amounts fully balanced to the paise" : "Unallocated Balance (Must equal ₹0.00)"}
                </span>
                <span className="font-mono font-bold text-sm">
                  {isAmountBalanced ? "₹0.00" : `₹${unallocatedAmount.toFixed(2)}`}
                </span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="pt-2 border-t">
          <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={busy || (splitTab === "item" ? !secondShare || preview.isError || preview.isFetching : !isAmountBalanced)}
            onClick={handleExecuteSplit}
          >
            {busy ? "Splitting…" : "Confirm Bill Split"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ==========================================================================
   MODAL 3: STAFF CUSTOMIZATION MODAL (Hold/Fire, Course, Modifiers)
   ========================================================================== */
function StaffCustomizationModal({
  item,
  onClose,
  onAdd,
}: {
  item: any;
  onClose: () => void;
  onAdd: (line: {
    menuItemId: string;
    name: string;
    quantity: number;
    price: number;
    releaseState: "Fired" | "Held";
    courseName?: string;
    specialInstructions?: string;
    selectedModifiers?: { modifierGroupId: string; modifierOptionId: string; optionName: string; priceDelta: number }[];
  }) => void;
}) {
  const [qty, setQty] = useState(1);
  const [course, setCourse] = useState("");
  const [releaseState, setReleaseState] = useState<"Fired" | "Held">("Fired");
  const [instructions, setInstructions] = useState("");
  const [selectedOptionIds, setSelectedOptionIds] = useState<Record<string, string[]>>({});

  useEffect(() => {
    const initial: Record<string, string[]> = {};
    for (const group of item.modifierGroups || []) {
      if (group.minSelections > 0 && group.options?.length > 0 && group.maxSelections === 1) {
        initial[group.id] = [group.options[0].id];
      }
    }
    setSelectedOptionIds(initial);
  }, [item]);

  const toggleOption = (groupId: string, optionId: string, maxSelections: number) => {
    setSelectedOptionIds((prev) => {
      const current = prev[groupId] || [];
      if (maxSelections === 1) {
        return { ...prev, [groupId]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
      }
      if (current.length < maxSelections) {
        return { ...prev, [groupId]: [...current, optionId] };
      }
      return prev;
    });
  };

  const isValid = useMemo(() => {
    for (const group of item.modifierGroups || []) {
      const count = (selectedOptionIds[group.id] || []).length;
      if (count < (group.minSelections || 0)) return false;
      if (count > (group.maxSelections || 1)) return false;
    }
    return true;
  }, [item, selectedOptionIds]);

  const selectedModifiersList = useMemo(() => {
    const list: { modifierGroupId: string; modifierOptionId: string; optionName: string; priceDelta: number }[] = [];
    for (const group of item.modifierGroups || []) {
      const chosenIds = selectedOptionIds[group.id] || [];
      for (const optId of chosenIds) {
        const opt = group.options?.find((o: any) => o.id === optId);
        if (opt) {
          list.push({
            modifierGroupId: group.id,
            modifierOptionId: opt.id,
            optionName: opt.name,
            priceDelta: Number(opt.priceDelta || 0),
          });
        }
      }
    }
    return list;
  }, [item, selectedOptionIds]);

  const modDelta = selectedModifiersList.reduce((s, m) => s + m.priceDelta, 0);
  const unitPrice = item.price + modDelta;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="relative w-full max-w-lg max-h-[90vh] overflow-hidden rounded-2xl bg-card border p-5 shadow-2xl flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={item.image || imageFor(item.name)}
              alt={item.name}
              className="h-12 w-12 shrink-0 rounded-lg object-cover bg-muted border border-border/50"
              onError={(e) => {
                const target = e.currentTarget as HTMLImageElement;
                const fallback = imageFor(item.name);
                if (target.src !== fallback) {
                  target.src = fallback;
                }
              }}
            />
            <div className="min-w-0">
              <h3 className="font-bold text-base truncate">{item.name}</h3>
              <p className="text-xs text-muted-foreground">{formatINR(item.price)} base · {item.category}</p>
            </div>
          </div>
          <button onClick={() => onClose()} className="rounded-full p-1 hover:bg-secondary">
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-3 space-y-4 text-xs">
          {item.modifierGroups?.map((group: any) => {
            const isSingle = group.maxSelections === 1;
            const chosen = selectedOptionIds[group.id] || [];
            const isMet = chosen.length >= group.minSelections;

            return (
              <div key={group.id} className="rounded-xl border p-3 bg-secondary/20">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold">{group.name}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full ${isMet ? "bg-primary/10 text-primary" : "bg-warning/10 text-warning font-bold"}`}>
                    {group.minSelections > 0 ? (isMet ? "Satisfied" : `Required (${group.minSelections})`) : "Optional"}
                  </span>
                </div>
                <div className="space-y-1.5 mt-2">
                  {group.options?.map((opt: any) => {
                    const isSelected = chosen.includes(opt.id);
                    const delta = Number(opt.priceDelta || 0);

                    return (
                      <label
                        key={opt.id}
                        onClick={() => toggleOption(group.id, opt.id, group.maxSelections)}
                        className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${
                          isSelected ? "border-primary bg-primary-soft/50 font-medium" : "border-border bg-card"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input type={isSingle ? "radio" : "checkbox"} checked={isSelected} onChange={() => {}} />
                          <span>{opt.name}</span>
                        </div>
                        <span className="text-muted-foreground">
                          {delta > 0 ? `+${formatINR(delta)}` : delta < 0 ? `-${formatINR(Math.abs(delta))}` : "Free"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold mb-1">Course</label>
              <select className="w-full rounded border bg-background p-1.5 text-xs" value={course} onChange={(e) => setCourse(e.target.value)}>
                <option value="">No Course</option>
                <option value="Starters">Starters</option>
                <option value="Mains">Mains</option>
                <option value="Desserts">Desserts</option>
                <option value="Beverages">Beverages</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Release Timing</label>
              <select className="w-full rounded border bg-background p-1.5 text-xs" value={releaseState} onChange={(e) => setReleaseState(e.target.value as any)}>
                <option value="Fired">Fire Now 🔥</option>
                <option value="Held">Hold ⏸</option>
              </select>
            </div>
          </div>

          <div>
            <CookingNoteField value={instructions} change={setInstructions} />
          </div>
        </div>

        <div className="pt-3 border-t flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 border rounded-full px-2 py-0.5">
            <button onClick={() => setQty(Math.max(1, qty - 1))} disabled={qty <= 1} className="px-1 font-bold disabled:opacity-40">−</button>
            <span className="font-bold">{qty}</span>
            <button onClick={() => setQty(qty + 1)} className="px-1 font-bold">+</button>
          </div>
          <button
            disabled={!isValid}
            onClick={() => {
              onAdd({
                menuItemId: item.id,
                name: item.name,
                quantity: qty,
                price: unitPrice,
                releaseState,
                courseName: course || undefined,
                specialInstructions: instructions.trim() || undefined,
                selectedModifiers: selectedModifiersList.length > 0 ? selectedModifiersList : undefined,
              });
              onClose();
            }}
            className="flex-1 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            Add to Order · {formatINR(unitPrice * qty)}
          </button>
        </div>
      </div>
    </div>
  );
}
