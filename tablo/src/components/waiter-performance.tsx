import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { apiClient } from "@/services/apiClient";

type Performance = {
  minimumRatings: number;
  rows: {
    id: string;
    name: string;
    count: number;
    average: number;
    fiveStars: number;
    leader: boolean;
  }[];
  comments: {
    orderId: string;
    waiterName: string;
    stars: number;
    comment: string;
    ratedAtUtc: string;
  }[];
};

export function WaiterPerformance({ restaurantId }: { restaurantId: string }) {
  const [open, setOpen] = useState(false);
  const current = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);
  const [month, setMonth] = useState(current);
  const query = useQuery({
    queryKey: ["waiter-performance", restaurantId, month],
    queryFn: () =>
      apiClient<Performance>(
        "/restaurants/" + restaurantId + "/waiter-performance?month=" + encodeURIComponent(month),
      ),
    enabled: open && !!month,
    retry: 1,
  });
  const report = query.data;
  const leaders = report?.rows.filter((row) => row.leader) ?? [];
  return (
    <details
      className="mt-6 rounded-2xl border bg-card p-4 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">Monthly waiter performance</summary>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label>
          Rating month (IST){" "}
          <input
            className="max-w-full rounded-lg border bg-background p-2"
            type="month"
            min="2000-01"
            max={current}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>
        <button
          className="font-medium text-primary"
          disabled={query.isFetching || !month}
          onClick={() => void query.refetch()}
        >
          Refresh
        </button>
      </div>
      {!month ? (
        <p>Select a month.</p>
      ) : query.isError ? (
        <p role="alert">Could not load ratings. Try refreshing.</p>
      ) : !report ? (
        <p role="status">Loading ratings…</p>
      ) : report.rows.length === 0 ? (
        <p className="mt-4 text-muted-foreground">
          No service ratings this month. Customers can rate served orders assigned to waiters.
        </p>
      ) : (
        <>
          <div className="my-4 rounded-xl bg-primary/10 p-4">
            <p className="flex items-center gap-2 font-semibold">
              <Trophy className="h-4 w-4 text-primary" />
              {leaders.length > 1 ? "Top performers" : "Top performer"}
            </p>
            <p className="mt-1 break-words text-lg font-bold">
              {leaders.length
                ? leaders.map((row) => row.name).join(", ")
                : "No qualifying waiter yet"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Highest average from at least {report.minimumRatings} ratings received this month.
              Equal scores share the award.
            </p>
          </div>
          <ul className="divide-y">
            {report.rows.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{row.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.count} {row.count === 1 ? "rating" : "ratings"} · {row.fiveStars} with five
                    stars
                  </p>
                </div>
                <strong className="shrink-0">{row.average.toFixed(2)} / 5</strong>
              </li>
            ))}
          </ul>
          {report.comments.length > 0 && (
            <details className="mt-3">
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
    </details>
  );
}
