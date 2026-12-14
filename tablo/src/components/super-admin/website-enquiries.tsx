import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getWebsiteEnquiries,
  retryWebsiteEnquiryEmail,
  updateWebsiteEnquiryStatus,
} from "@/services/website-enquiries";
import type {
  EnquiryStatus,
  WebsiteEnquiryInbox,
  WebsiteEnquiryItem,
} from "@/services/website-enquiries";

function timestamp(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
export function WebsiteEnquiriesPane() {
  const [data, setData] = useState<WebsiteEnquiryInbox | null>(null);
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError("");
    try {
      const result = await getWebsiteEnquiries(
        { page, status, kind, search: query },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setData(result);
      setSelectedId((previous) =>
        result.items.some((item) => item.id === previous)
          ? previous
          : (result.items[0]?.id ?? null),
      );
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "Couldn’t load enquiries.");
        setData(null);
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [page, status, kind, query]);
  useEffect(() => {
    void load();
    return () => pending.current?.abort();
  }, [load]);
  const selected = data?.items.find((item) => item.id === selectedId);
  async function changeStatus(item: WebsiteEnquiryItem, value: EnquiryStatus) {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await updateWebsiteEnquiryStatus(item.id, value);
      setNotice("Enquiry status updated.");
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t update status.");
    } finally {
      setBusy(false);
    }
  }
  async function retry(item: WebsiteEnquiryItem) {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await retryWebsiteEnquiryEmail(item.id);
      setNotice("Email notification queued. Refresh to check its status.");
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t queue the email.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-5" aria-labelledby="website-enquiries-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="website-enquiries-title" className="text-2xl font-bold">
            Website enquiries
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Demo requests and contact messages from the public website.
          </p>
        </div>
        <Button variant="outline" onClick={() => void load()} disabled={loading || busy}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>
      {data && (
        <p className="text-sm text-muted-foreground">
          {data.newCount} new · {data.total} matching enquiries · Times shown in IST
        </p>
      )}
      {data && !data.emailConfigured && (
        <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
          Email delivery is not configured. Enquiries stay saved here; configure the recipient and
          mail provider on the API server.
        </p>
      )}
      {data?.emailMode === "Local capture" && (
        <p className="rounded-lg border bg-muted/40 p-3 text-sm">
          Mail is in local capture mode. Messages are written to local files, not delivered to an
          inbox.
        </p>
      )}
      {data?.emailConfigured && data.emailMode === "Email" && (
        <p className="text-sm text-muted-foreground">
          Notifications go to {data.notificationEmail}. “Sent” means accepted by the configured mail
          service.
        </p>
      )}
      <form
        className="flex flex-wrap gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setQuery(search.trim());
        }}
      >
        <Input
          aria-label="Search website enquiries"
          placeholder="Name, restaurant, email or city"
          value={search}
          maxLength={160}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full sm:max-w-sm"
        />
        <select
          aria-label="Filter enquiry status"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {["New", "Contacted", "Closed"].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <select
          aria-label="Filter enquiry type"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All types</option>
          <option value="demo">Demo requests</option>
          <option value="contact">Contact messages</option>
        </select>
        <Button type="submit" disabled={busy}>
          Search
        </Button>
      </form>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {loading ? (
        <div role="status" className="flex items-center gap-2 py-8 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading enquiries…
        </div>
      ) : (
        data && (
          <>
            {data.items.length === 0 ? (
              <p className="rounded-lg border p-8 text-center text-muted-foreground">
                No enquiries match these filters.
              </p>
            ) : (
              <div className="grid gap-5 xl:grid-cols-[minmax(280px,.8fr)_minmax(0,1.2fr)]">
                <ul className="space-y-2" aria-label="Website enquiry list">
                  {data.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(item.id);
                          setNotice("");
                        }}
                        aria-pressed={item.id === selectedId}
                        className={`w-full rounded-lg border p-4 text-left transition-colors ${item.id === selectedId ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40"}`}
                      >
                        <div className="flex flex-wrap justify-between gap-2">
                          <strong className="break-words">{item.restaurant}</strong>
                          <span className="text-xs text-muted-foreground">{item.status}</span>
                        </div>
                        <p className="text-sm mt-1 break-words">
                          {item.name} · {item.kind === "demo" ? "Demo" : "Contact"}
                        </p>
                        <p className="text-xs text-muted-foreground mt-2">
                          {timestamp(item.createdAtUtc)} · Email:{" "}
                          {item.emailStatus === "NotQueued" ? "Not queued" : item.emailStatus}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
                {selected && (
                  <article
                    className="min-w-0 rounded-xl border bg-card p-5 sm:p-6 space-y-5"
                    aria-label="Selected website enquiry"
                  >
                    <div>
                      <h2 className="text-xl font-semibold break-words">{selected.restaurant}</h2>
                      <p className="text-sm text-muted-foreground mt-1">
                        {selected.kind === "demo" ? "Demo request" : "Contact enquiry"}
                      </p>
                    </div>
                    <dl className="grid gap-4 sm:grid-cols-2 text-sm">
                      <div>
                        <dt className="text-muted-foreground">Name</dt>
                        <dd className="break-words">{selected.name}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">City</dt>
                        <dd className="break-words">{selected.city}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Email</dt>
                        <dd className="break-all">
                          <a className="underline" href={`mailto:${selected.email}`}>
                            {selected.email}
                          </a>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Phone</dt>
                        <dd>
                          <a
                            className="underline"
                            href={`tel:${selected.phone.replace(/[^+0-9]/g, "")}`}
                          >
                            {selected.phone}
                          </a>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Plan</dt>
                        <dd>{selected.plan || "Not specified"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Received</dt>
                        <dd>{timestamp(selected.createdAtUtc)}</dd>
                      </div>
                    </dl>
                    <div>
                      <h3 className="font-medium text-sm mb-2">Message</h3>
                      <p className="whitespace-pre-wrap break-words text-sm">
                        {selected.message || "No message provided."}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground break-all">
                      Reference: {selected.id}
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="text-sm">
                        Status
                        <select
                          aria-label="Update enquiry status"
                          value={selected.status}
                          disabled={busy}
                          onChange={(event) =>
                            void changeStatus(selected, event.target.value as EnquiryStatus)
                          }
                          className="ml-3 h-10 rounded-md border bg-background px-3"
                        >
                          {["New", "Contacted", "Closed"].map((value) => (
                            <option key={value}>{value}</option>
                          ))}
                        </select>
                      </label>
                      {(selected.emailStatus === "Failed" ||
                        selected.emailStatus === "NotQueued") && (
                        <Button
                          variant="outline"
                          disabled={busy || !data.emailConfigured}
                          onClick={() => void retry(selected)}
                        >
                          <Mail className="mr-2 h-4 w-4" />
                          {selected.emailStatus === "NotQueued"
                            ? "Send notification"
                            : "Retry email"}
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Email:{" "}
                      {selected.emailStatus === "NotQueued" ? "Not queued" : selected.emailStatus} ·{" "}
                      {selected.emailAttempts} attempts
                      {selected.emailSentAtUtc
                        ? ` · Accepted ${timestamp(selected.emailSentAtUtc)}`
                        : ""}
                    </p>
                    {selected.emailLastError && (
                      <p className="text-sm text-destructive">{selected.emailLastError}</p>
                    )}
                  </article>
                )}
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={page <= 1 || busy}
                onClick={() => setPage((value) => value - 1)}
              >
                Previous
              </Button>
              <span className="text-sm">
                Page {data.page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}
              </span>
              <Button
                variant="outline"
                disabled={page * data.pageSize >= data.total || busy}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </Button>
            </div>
          </>
        )
      )}
    </section>
  );
}
