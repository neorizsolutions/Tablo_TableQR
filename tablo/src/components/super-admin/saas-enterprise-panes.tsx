import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Download,
  Eye,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  UserCog,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/services/apiClient";

function downloadCsv(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ==========================================================================
   1. PAYMENT & INVOICE LEDGER
   ========================================================================== */
export function InvoicesPane() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [tenants, setTenants] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [previewInv, setPreviewInv] = useState<any | null>(null);
  const [form, setForm] = useState({
    restaurantId: "",
    planCode: "premium",
    amountInr: "4999",
    paymentMethod: "Razorpay",
    transactionRef: "",
    status: "Paid",
    notes: "",
  });

  const load = async () => {
    setLoading(true);
    try {
      const [invData, tenantData] = await Promise.all([
        apiClient<any[]>("/sysadmin/invoices"),
        apiClient<any[]>("/sysadmin/tenants"),
      ]);
      setInvoices(Array.isArray(invData) ? invData : []);
      setTenants(Array.isArray(tenantData) ? tenantData : []);
      if (Array.isArray(tenantData) && tenantData.length > 0 && !form.restaurantId) {
        setForm((prev) => ({ ...prev, restaurantId: tenantData[0].id }));
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load invoices");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      if (statusFilter !== "all" && (inv.status || "").toLowerCase() !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (inv.restaurantName || "").toLowerCase().includes(q) ||
        (inv.invoiceNumber || "").toLowerCase().includes(q) ||
        (inv.transactionRef || "").toLowerCase().includes(q)
      );
    });
  }, [invoices, statusFilter, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiClient<any>("/sysadmin/invoices", {
        method: "POST",
        body: JSON.stringify({
          restaurantId: form.restaurantId,
          planCode: form.planCode,
          amountInr: Number(form.amountInr) || 0,
          paymentMethod: form.paymentMethod,
          transactionRef: form.transactionRef || undefined,
          status: form.status,
          notes: form.notes || undefined,
        }),
      });
      setInvoices((prev) => [created, ...prev]);
      setCreateOpen(false);
      toast.success(`Invoice ${created.invoiceNumber} recorded.`);
    } catch (err: any) {
      toast.error(err.message || "Failed to create invoice");
    }
  };

  const handleRetryDunning = async (id: string) => {
    try {
      const updated = await apiClient<any>(`/sysadmin/invoices/${id}/retry-dunning`, { method: "POST" });
      setInvoices((prev) => prev.map((i) => (i.id === id ? updated : i)));
      toast.success("Dunning retry succeeded — invoice marked Paid.");
    } catch (err: any) {
      toast.error(err.message || "Dunning retry failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Invoices &amp; Payment Ledger</h2>
          <p className="text-xs text-muted-foreground">
            Track Razorpay, Stripe, and Manual UTR collections, 18% GST invoices, and failed payment dunning retries.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCsv(
                "tablo-invoices.csv",
                ["Invoice #", "Restaurant", "Plan", "Subtotal", "GST", "Total", "Method", "Ref", "Status"],
                filtered.map((i) => [
                  i.invoiceNumber,
                  i.restaurantName,
                  i.planCode,
                  i.amountInr,
                  i.gstAmountInr,
                  i.totalInr,
                  i.paymentMethod,
                  i.transactionRef,
                  i.status,
                ])
              )
            }
            className="gap-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5 text-xs font-semibold">
            <Plus className="h-4 w-4" /> Record Payment
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search invoice #, restaurant, or transaction ref..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-xs"
          />
        </div>
        <div className="flex gap-1">
          {["all", "paid", "pending", "failed"].map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "default" : "outline"}
              onClick={() => setStatusFilter(st)}
              className="text-xs capitalize"
            >
              {st}
            </Button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border bg-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-muted-foreground">Loading invoices...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">No invoices found.</div>
        ) : (
          <div className="divide-y">
            {filtered.map((inv) => (
              <div key={inv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold">{inv.invoiceNumber}</span>
                    <span className="font-semibold text-sm">{inv.restaurantName}</span>
                    <Badge variant="outline" className="text-[10px] uppercase">{inv.planCode}</Badge>
                    <Badge
                      variant="outline"
                      className={
                        inv.status === "Paid"
                          ? "border-primary/30 bg-primary/10 text-primary text-[10px]"
                          : inv.status === "Failed"
                            ? "border-destructive/30 bg-destructive/10 text-destructive text-[10px]"
                            : "border-warning/30 bg-warning/10 text-warning text-[10px]"
                      }
                    >
                      {inv.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Method: {inv.paymentMethod} {inv.transactionRef ? `· Ref: ${inv.transactionRef}` : ""} · Base: ₹{Number(inv.amountInr).toFixed(2)} + GST: ₹{Number(inv.gstAmountInr).toFixed(2)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">₹{Number(inv.totalInr).toFixed(2)}</span>
                  <Button variant="outline" size="sm" onClick={() => setPreviewInv(inv)} className="text-xs gap-1">
                    <Receipt className="h-3.5 w-3.5" /> GST Invoice
                  </Button>
                  {inv.status === "Failed" && (
                    <Button size="sm" onClick={() => handleRetryDunning(inv.id)} className="text-xs gap-1">
                      <RefreshCw className="h-3.5 w-3.5" /> Retry Dunning
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-card border rounded-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="font-bold text-base">Record SaaS Payment &amp; Generate GST Invoice</h3>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold">Restaurant</label>
                <select
                  className="w-full mt-1 border rounded-md px-3 py-2 bg-background"
                  value={form.restaurantId}
                  onChange={(e) => setForm({ ...form, restaurantId: e.target.value })}
                  required
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold">Plan Code</label>
                  <select
                    className="w-full mt-1 border rounded-md px-3 py-2 bg-background"
                    value={form.planCode}
                    onChange={(e) => setForm({ ...form, planCode: e.target.value })}
                  >
                    <option value="basic">Basic</option>
                    <option value="plus">Plus</option>
                    <option value="premium">Premium</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold">Base Amount (₹)</label>
                  <Input
                    type="number"
                    value={form.amountInr}
                    onChange={(e) => setForm({ ...form, amountInr: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold">Gateway / Method</label>
                  <select
                    className="w-full mt-1 border rounded-md px-3 py-2 bg-background"
                    value={form.paymentMethod}
                    onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                  >
                    <option value="Razorpay">Razorpay</option>
                    <option value="Stripe">Stripe</option>
                    <option value="ManualUTR">Manual UTR / NEFT</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold">Status</label>
                  <select
                    className="w-full mt-1 border rounded-md px-3 py-2 bg-background"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                  >
                    <option value="Paid">Paid</option>
                    <option value="Pending">Pending</option>
                    <option value="Failed">Failed</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-semibold">Transaction / UTR Reference</label>
                <Input
                  placeholder="pay_P8x... or UTR123456"
                  value={form.transactionRef}
                  onChange={(e) => setForm({ ...form, transactionRef: e.target.value })}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
                <Button type="submit">Save Invoice</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewInv && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-card border rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-base">Tax Invoice (GST 18%)</h3>
              <Badge variant="outline">{previewInv.invoiceNumber}</Badge>
            </div>
            <div className="space-y-1">
              <p><strong>Billed To:</strong> {previewInv.restaurantName}</p>
              <p><strong>Plan Tier:</strong> {previewInv.planCode?.toUpperCase()}</p>
              <p><strong>Payment Method:</strong> {previewInv.paymentMethod} ({previewInv.transactionRef || "N/A"})</p>
              <p><strong>Status:</strong> {previewInv.status}</p>
            </div>
            <div className="border-t pt-2 space-y-1">
              <div className="flex justify-between"><span>Subscription Base</span><span>₹{Number(previewInv.amountInr).toFixed(2)}</span></div>
              <div className="flex justify-between"><span>IGST / CGST+SGST (18%)</span><span>₹{Number(previewInv.gstAmountInr).toFixed(2)}</span></div>
              <div className="flex justify-between font-bold text-sm border-t pt-1"><span>Grand Total</span><span>₹{Number(previewInv.totalInr).toFixed(2)}</span></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => window.print()}>Print</Button>
              <Button onClick={() => setPreviewInv(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   2. EXCEPTION & CRASH LOGS
   ========================================================================== */
export function ExceptionLogsPane() {
  const [logs, setLogs] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | "unresolved" | "resolved">("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiClient<any[]>("/sysadmin/exception-logs");
      setLogs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      toast.error(err.message || "Failed to load exception logs");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      if (statusFilter === "unresolved" && l.isResolved) return false;
      if (statusFilter === "resolved" && !l.isResolved) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (l.exceptionType || "").toLowerCase().includes(q) ||
        (l.message || "").toLowerCase().includes(q) ||
        (l.requestPath || "").toLowerCase().includes(q)
      );
    });
  }, [logs, statusFilter, search]);

  const resolveLog = async (id: string) => {
    try {
      const updated = await apiClient<any>(`/sysadmin/exception-logs/${id}/resolve`, { method: "PUT" });
      setLogs((prev) => prev.map((l) => (l.id === id ? updated : l)));
      toast.success("Exception marked resolved.");
    } catch (err: any) {
      toast.error(err.message || "Failed to resolve");
    }
  };

  const clearResolved = async () => {
    try {
      const res = await apiClient<any>("/sysadmin/exception-logs/clear-resolved", { method: "DELETE" });
      setLogs((prev) => prev.filter((l) => !l.isResolved));
      toast.success(`Cleared ${res.cleared ?? 0} resolved log(s).`);
    } catch (err: any) {
      toast.error(err.message || "Failed to clear resolved logs");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Bug className="h-5 w-5 text-destructive" /> Exception &amp; Crash Logs
          </h2>
          <p className="text-xs text-muted-foreground">
            Captured unhandled backend API exceptions and frontend UI crashes with stack traces and resolution tracking.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} className="gap-1.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={clearResolved} className="gap-1.5 text-xs text-destructive">
            <Trash2 className="h-3.5 w-3.5" /> Clear Resolved
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search exception type, message, or path..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-xs"
          />
        </div>
        <div className="flex gap-1">
          {(["all", "unresolved", "resolved"] as const).map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "default" : "outline"}
              onClick={() => setStatusFilter(st)}
              className="text-xs capitalize"
            >
              {st}
            </Button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border bg-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-muted-foreground">Loading exception logs...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">No exceptions recorded. Platform is clean!</div>
        ) : (
          <div className="divide-y">
            {filtered.map((item) => (
              <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="text-[10px]">{item.source}</Badge>
                    <Badge variant="outline" className="font-mono text-[10px]">{item.httpMethod} {item.statusCode}</Badge>
                    <span className="font-semibold text-sm text-destructive">{item.exceptionType}</span>
                    {item.isResolved ? (
                      <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary text-[10px]">Resolved</Badge>
                    ) : (
                      <Badge variant="outline" className="border-warning/30 bg-warning/10 text-warning text-[10px]">Unresolved</Badge>
                    )}
                  </div>
                  <p className="text-xs text-foreground truncate">{item.message}</p>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    {item.requestPath} · {new Date(item.createdAtUtc).toLocaleString()} {item.actorEmail ? `· ${item.actorEmail}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="outline" size="sm" onClick={() => setSelected(item)} className="text-xs gap-1">
                    <Eye className="h-3.5 w-3.5" /> Stack Trace
                  </Button>
                  {!item.isResolved && (
                    <Button size="sm" onClick={() => resolveLog(item.id)} className="text-xs gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-card border rounded-2xl max-w-2xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">{selected.exceptionType} — {selected.requestPath}</h3>
              <Button size="sm" variant="outline" onClick={() => setSelected(null)}>Close</Button>
            </div>
            <p className="text-xs text-destructive font-medium">{selected.message}</p>
            <pre className="bg-muted p-3 rounded-lg text-[11px] overflow-auto max-h-80 font-mono whitespace-pre-wrap">
              {selected.stackTrace || "No stack trace captured."}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   3. INTEGRATION & WEBHOOK LOGS
   ========================================================================== */
export function WebhookLogsPane() {
  const [logs, setLogs] = useState<any[]>([]);
  const [providerFilter, setProviderFilter] = useState("all");
  const [selected, setSelected] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiClient<any[]>("/sysadmin/webhook-logs");
      setLogs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      toast.error(err.message || "Failed to load webhook logs");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    return logs.filter((w) => providerFilter === "all" || (w.provider || "").toLowerCase() === providerFilter);
  }, [logs, providerFilter]);

  const retryWebhook = async (id: string) => {
    try {
      const updated = await apiClient<any>(`/sysadmin/webhook-logs/${id}/retry`, { method: "POST" });
      setLogs((prev) => prev.map((w) => (w.id === id ? updated : w)));
      toast.success("Webhook redelivered successfully.");
    } catch (err: any) {
      toast.error(err.message || "Retry failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Webhook className="h-5 w-5 text-primary" /> Integration &amp; Webhook Logs
          </h2>
          <p className="text-xs text-muted-foreground">
            Monitor Swiggy, Zomato, WhatsApp, Email, and Thermal POS delivery attempts and retry failed payloads.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-1.5 text-xs">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-1">
        {["all", "swiggy", "zomato", "whatsapp", "email", "thermalpos"].map((p) => (
          <Button
            key={p}
            size="sm"
            variant={providerFilter === p ? "default" : "outline"}
            onClick={() => setProviderFilter(p)}
            className="text-xs capitalize"
          >
            {p}
          </Button>
        ))}
      </div>

      <div className="rounded-xl border bg-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-muted-foreground">Loading webhook logs...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">No webhook deliveries recorded yet.</div>
        ) : (
          <div className="divide-y">
            {filtered.map((w) => (
              <div key={w.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="text-[10px]">{w.provider}</Badge>
                    <span className="font-semibold text-sm">{w.eventType}</span>
                    <span className="text-xs text-muted-foreground">{w.restaurantName}</span>
                    <Badge
                      variant="outline"
                      className={
                        w.status === "Delivered"
                          ? "border-primary/30 bg-primary/10 text-primary text-[10px]"
                          : "border-destructive/30 bg-destructive/10 text-destructive text-[10px]"
                      }
                    >
                      {w.status} ({w.statusCode})
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">
                    {w.endpointUrl} · Attempts: {w.attemptCount} {w.errorMessage ? `· Error: ${w.errorMessage}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setSelected(w)} className="text-xs">Payload</Button>
                  {w.status !== "Delivered" && (
                    <Button size="sm" onClick={() => retryWebhook(w.id)} className="text-xs gap-1">
                      <RefreshCw className="h-3.5 w-3.5" /> Retry
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-card border rounded-2xl max-w-xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">{selected.provider} · {selected.eventType}</h3>
              <Button size="sm" variant="outline" onClick={() => setSelected(null)}>Close</Button>
            </div>
            <pre className="bg-muted p-3 rounded-lg text-[11px] overflow-auto max-h-72 font-mono whitespace-pre-wrap">
              {selected.payloadPreview || "{}"}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   4. MULTI-OPERATOR SUPER ADMIN RBAC
   ========================================================================== */
export function OperatorsPane() {
  const [operators, setOperators] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    email: "",
    displayName: "",
    password: "",
    operatorRole: "SupportAgent",
  });

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiClient<any[]>("/sysadmin/operators");
      setOperators(Array.isArray(data) ? data : []);
    } catch (err: any) {
      toast.error(err.message || "Failed to load operators");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiClient<any>("/sysadmin/operators", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setOperators((prev) => [...prev, created]);
      setOpen(false);
      setForm({ email: "", displayName: "", password: "", operatorRole: "SupportAgent" });
      toast.success("Platform operator created.");
    } catch (err: any) {
      toast.error(err.message || "Failed to create operator");
    }
  };

  const toggleOp = async (id: string) => {
    try {
      const res = await apiClient<any>(`/sysadmin/operators/${id}/toggle`, { method: "PUT" });
      setOperators((prev) => prev.map((o) => (o.id === id ? { ...o, isActive: res.isActive } : o)));
      toast.success("Operator status updated.");
    } catch (err: any) {
      toast.error(err.message || "Failed to toggle operator");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <UserCog className="h-5 w-5 text-primary" /> Platform Operators &amp; RBAC
          </h2>
          <p className="text-xs text-muted-foreground">
            Manage scoped Super Admin team accounts (PlatformOwner, SupportAgent, BillingManager, DevOps).
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)} className="gap-1.5 text-xs font-semibold">
          <Plus className="h-4 w-4" /> Add Operator
        </Button>
      </div>

      <div className="rounded-xl border bg-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-muted-foreground">Loading operators...</div>
        ) : operators.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">No operators found.</div>
        ) : (
          <div className="divide-y">
            {operators.map((op) => (
              <div key={op.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{op.displayName}</span>
                    <Badge variant="outline" className="text-[10px]">
                      <Shield className="h-3 w-3 mr-1" /> {op.operatorRole}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={
                        op.isActive
                          ? "border-primary/30 bg-primary/10 text-primary text-[10px]"
                          : "border-destructive/30 bg-destructive/10 text-destructive text-[10px]"
                      }
                    >
                      {op.isActive ? "Active" : "Disabled"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{op.email}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => toggleOp(op.id)} className="text-xs">
                  {op.isActive ? "Disable" : "Enable"}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-card border rounded-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="font-bold text-base">Create Scoped Platform Operator</h3>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold">Display Name</label>
                <Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} required />
              </div>
              <div>
                <label className="font-semibold">Email / Login</label>
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </div>
              <div>
                <label className="font-semibold">Password</label>
                <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
              </div>
              <div>
                <label className="font-semibold">Operator Role</label>
                <select
                  className="w-full mt-1 border rounded-md px-3 py-2 bg-background"
                  value={form.operatorRole}
                  onChange={(e) => setForm({ ...form, operatorRole: e.target.value })}
                >
                  <option value="SupportAgent">SupportAgent (Support Inbox Only)</option>
                  <option value="BillingManager">BillingManager (Billing, Invoices &amp; Plans)</option>
                  <option value="DevOps">DevOps (Health, Exceptions &amp; Webhooks)</option>
                  <option value="PlatformOwner">PlatformOwner (Full Access)</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit">Create Operator</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   5. GLOBAL PLATFORM SETTINGS & MAINTENANCE MODE
   ========================================================================== */
export function PlatformSettingsPane() {
  const [setting, setSetting] = useState<any>({
    maintenanceMode: false,
    maintenanceMessage: "Tablo is undergoing scheduled maintenance. Please check back shortly.",
    defaultTrialDays: 14,
    allowSelfSignup: true,
    globalEnableMarketplace: true,
    globalEnableWhatsapp: true,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiClient<any>("/sysadmin/settings")
      .then((d) => d && setSetting(d))
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await apiClient<any>("/sysadmin/settings", {
        method: "PUT",
        body: JSON.stringify(setting),
      });
      setSetting(updated);
      toast.success("Platform settings saved.");
    } catch (err: any) {
      toast.error(err.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
          <SlidersHorizontal className="h-5 w-5 text-primary" /> Global Platform Settings &amp; Kill-Switches
        </h2>
        <p className="text-xs text-muted-foreground">
          Control global maintenance mode, default trial duration, self-signup, and platform-wide feature kill-switches.
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-xl border bg-card p-5 space-y-4 text-xs">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <p className="font-semibold text-sm flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-warning" /> Maintenance Mode
            </p>
            <p className="text-muted-foreground">Display maintenance banner across tenant workspaces.</p>
          </div>
          <input
            type="checkbox"
            checked={Boolean(setting.maintenanceMode)}
            onChange={(e) => setSetting({ ...setting, maintenanceMode: e.target.checked })}
            className="h-4 w-4 accent-primary"
          />
        </div>

        <div>
          <label className="font-semibold">Maintenance Message</label>
          <Textarea
            className="mt-1 text-xs"
            value={setting.maintenanceMessage || ""}
            onChange={(e) => setSetting({ ...setting, maintenanceMessage: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="font-semibold">Default Trial Days</label>
            <Input
              type="number"
              min={1}
              max={90}
              className="mt-1 text-xs"
              value={setting.defaultTrialDays}
              onChange={(e) => setSetting({ ...setting, defaultTrialDays: Number(e.target.value) || 14 })}
            />
          </div>
        </div>

        <div className="space-y-2 border-t pt-3">
          <label className="flex items-center justify-between">
            <span>Allow Restaurant Self-Signup</span>
            <input
              type="checkbox"
              checked={Boolean(setting.allowSelfSignup)}
              onChange={(e) => setSetting({ ...setting, allowSelfSignup: e.target.checked })}
              className="h-4 w-4 accent-primary"
            />
          </label>
          <label className="flex items-center justify-between">
            <span>Global Marketplace Sync (Swiggy/Zomato)</span>
            <input
              type="checkbox"
              checked={Boolean(setting.globalEnableMarketplace)}
              onChange={(e) => setSetting({ ...setting, globalEnableMarketplace: e.target.checked })}
              className="h-4 w-4 accent-primary"
            />
          </label>
          <label className="flex items-center justify-between">
            <span>Global WhatsApp Notifications</span>
            <input
              type="checkbox"
              checked={Boolean(setting.globalEnableWhatsapp)}
              onChange={(e) => setSetting({ ...setting, globalEnableWhatsapp: e.target.checked })}
              className="h-4 w-4 accent-primary"
            />
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save Platform Settings"}</Button>
        </div>
      </form>
    </div>
  );
}
