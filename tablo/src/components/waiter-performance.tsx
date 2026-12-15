import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/apiClient";
import { MetricCard, FilterBar, StatusBadge } from "./workspace-ui";

type Performance = {
  minimumRatings: number;
  activeWaiters: number;
  ordersHandled: number;
  average: number | null;
  totalRatings: number;
  roster: { id: string; name: string; ordersHandled: number }[];
  rows: {
    id: string;
    name: string;
    count: number;
    average: number;
    fiveStars: number;
    leader: boolean;
    rank: number | null;
    ordersHandled: number;
    distribution: number[];
  }[];
  trends: { month: string; count: number; average: number | null }[];
  comments: {
    orderId: string;
    waiterName: string;
    stars: number;
    comment: string;
    ratedAtUtc: string;
  }[];
};

export function WaiterPerformance({
  restaurantId,
  expanded = false,
}: {
  restaurantId: string;
  expanded?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);
  const [month, setMonth] = useState(current);
  const [waiter, setWaiter] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("ranking");
  const query = useQuery({
    queryKey: ["waiter-performance", restaurantId, month, waiter],
    queryFn: () =>
      apiClient<Performance>(
        `/restaurants/${restaurantId}/waiter-performance?month=${encodeURIComponent(month)}${waiter ? `&waiterId=${waiter}` : ""}`,
      ),
    enabled: (expanded || open) && !!month,
    retry: 1,
  });
  const report = query.data;
  const rows = [...(report?.rows ?? [])].filter((row) =>
    row.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "ratings") rows.sort((a, b) => b.count - a.count);
  const Panel = expanded ? "section" : "details";
  return (
    <Panel
      className="mt-6 rounded-2xl border bg-card p-4 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      {expanded ? (
        <h2 className="text-lg font-semibold">Monthly waiter performance</h2>
      ) : (
        <summary className="cursor-pointer font-semibold">Monthly waiter performance</summary>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label>
          Rating month (IST)
          <input
            className="ml-2 max-w-full rounded-lg border bg-background p-2"
            type="month"
            min="2000-01"
            max={current}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>
        <label>
          Waiter
          <select
            className="ml-2 max-w-full rounded-lg border bg-background p-2"
            value={waiter}
            onChange={(e) => setWaiter(e.target.value)}
          >
            <option value="">All waiters</option>
            {report?.roster?.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="p-2 font-medium text-primary"
          disabled={query.isFetching || !month}
          onClick={() => void query.refetch()}
        >
          Refresh
        </button>
      </div>
      {!month ? (
        <p>Select a month.</p>
      ) : query.isError ? (
        <p role="alert">Could not load performance. Try refreshing.</p>
      ) : !report ? (
        <p role="status">Loading performance...</p>
      ) : (
        <>
          <div className="my-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Active waiters" value={report.activeWaiters ?? "—"} />
            <MetricCard
              label="Orders handled"
              value={report.ordersHandled ?? "—"}
              detail="Tracked dine-in orders served in this IST month"
            />
            <MetricCard
              label="Customer ratings"
              value={report.totalRatings ?? report.rows.reduce((sum, row) => sum + row.count, 0)}
            />
            <MetricCard
              label="Average customer rating"
              value={report.average?.toFixed(2) ?? "—"}
              detail="Calculated from original ratings"
            />
          </div>
          <p className="my-4 rounded-xl bg-primary/10 p-4">
            {report.rows.some((row) => row.leader) && (
              <strong className="mb-2 block">
                {report.rows
                  .filter((row) => row.leader)
                  .map((row) => row.name)
                  .join(", ")}
              </strong>
            )}
            Highest average requires at least {report.minimumRatings} ratings. Equal exact scores
            share the rank. Selecting a waiter filters their history; ranks remain restaurant-wide.
          </p>
          <FilterBar>
            <label className="min-w-0 flex-1">
              Search waiters
              <input
                className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label>
              Sort by
              <select
                className="ml-2 rounded border bg-background p-2"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="ranking">Server ranking</option>
                <option value="name">Waiter name</option>
                <option value="ratings">Number of ratings</option>
              </select>
            </label>
          </FilterBar>
          {!rows.length && (
            <p role="status" className="py-6 text-muted-foreground">
              No ratings match this selection.
            </p>
          )}
          <ul className="divide-y">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-3">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold"
                >
                  {row.name
                    .split(/\s+/)
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join("")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">
                    {row.rank != null && `#${row.rank} · `}
                    {row.name}
                  </p>
                  {row.leader && <StatusBadge tone="success">Best performer</StatusBadge>}
                  {row.count < report.minimumRatings && (
                    <p className="text-xs text-muted-foreground">Below award minimum</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {row.count} ratings · {row.ordersHandled ?? "—"} orders handled
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {row.distribution
                      ?.map((count, index) => `${index + 1} stars: ${count}`)
                      .join(" · ")}
                  </p>
                </div>
                <strong
                  className="shrink-0 tabular-nums"
                  aria-label={`${row.average.toFixed(2)} out of 5 stars`}
                >
                  {row.average.toFixed(2)} / 5
                </strong>
              </li>
            ))}
          </ul>
          <details className="mt-4">
            <summary className="cursor-pointer font-semibold">Monthly rating trend</summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left">
                <caption className="sr-only">Monthly rating trend for selected waiters</caption>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Ratings</th>
                    <th>Average</th>
                  </tr>
                </thead>
                <tbody>
                  {report.trends?.map((point) => (
                    <tr key={point.month}>
                      <td>{point.month}</td>
                      <td>{point.count}</td>
                      <td>{point.average?.toFixed(2) ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <details className="mt-4">
            <summary className="cursor-pointer font-semibold">Active waiter order counts</summary>
            <ul>
              {(report.roster ?? [])
                .filter((row) => !waiter || row.id === waiter)
                .map((row) => (
                  <li key={row.id} className="flex justify-between gap-3 py-2">
                    <span>{row.name}</span>
                    <span>{row.ordersHandled} orders</span>
                  </li>
                ))}
            </ul>
          </details>
          {report.comments.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer font-semibold">
                Latest comments ({report.comments.length})
              </summary>
              {report.comments.map((item) => (
                <blockquote
                  key={item.orderId}
                  className="mt-3 break-words rounded-xl bg-secondary p-3"
                >
                  <p className="mb-1 text-xs text-muted-foreground">
                    {item.waiterName} · {item.stars}/5 ·{" "}
                    {new Date(item.ratedAtUtc).toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </p>
                  {item.comment}
                </blockquote>
              ))}
            </details>
          )}
        </>
      )}
    </Panel>
  );
}
