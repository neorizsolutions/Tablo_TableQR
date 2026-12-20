import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, RefreshCw, Star } from "lucide-react";
import { crmApi } from "@/services/crm";
import { numericCodeFromId } from "@/services/receipt-print";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Please try again.";

export function QrGuestFeedback({ restaurantId }: { restaurantId: string }) {
  const client = useQueryClient();
  const key = ["qrGuestFeedback", restaurantId];
  const feedback = useQuery({
    queryKey: key,
    queryFn: () => crmApi.getFeedback(restaurantId),
    retry: false,
  });
  const review = useMutation({
    mutationFn: (id: string) => crmApi.updateFeedbackStatus(restaurantId, id, "Reviewed"),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  // QR feedback is recorded server-side against the dining bill after food is served.
  const rows = (feedback.data ?? []).filter(
    (row) => row.restaurantId === restaurantId && row.channel === "QrDineIn" && !!row.billId,
  );
  const average = rows.length
    ? (rows.reduce((sum, row) => sum + row.overallRating, 0) / rows.length).toFixed(1)
    : null;

  return (
    <section aria-label="QR customer feedback" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div>
          <h2 className="text-lg font-semibold">Feedback from QR-order customers</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Restaurant ratings submitted through Tablo after food is served.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void feedback.refetch()}
          disabled={feedback.isFetching}
        >
          <RefreshCw className="mr-2 size-4" />
          Refresh feedback
        </Button>
      </div>
      {feedback.isPending ? (
        <p role="status">Loading customer feedback…</p>
      ) : feedback.isError ? (
        <div role="alert" className="rounded-xl border border-destructive/40 p-5">
          <p className="font-semibold">Feedback could not load</p>
          <p className="mt-1 text-sm">{errorMessage(feedback.error)}</p>
          <Button variant="outline" className="mt-3" onClick={() => void feedback.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-card p-5">
              <p className="text-sm text-muted-foreground">Recent QR feedback</p>
              <p className="mt-2 text-3xl font-semibold">{rows.length}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <p className="text-sm text-muted-foreground">Average overall rating</p>
              <p className="mt-2 text-3xl font-semibold">
                {average ? `${average} / 5` : "No ratings yet"}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <p className="text-sm text-muted-foreground">Awaiting review</p>
              <p className="mt-2 text-3xl font-semibold">
                {rows.filter((row) => row.status === "New").length}
              </p>
            </div>
          </div>
          {!rows.length ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
              <MessageSquare className="mx-auto mb-3 size-8 text-muted-foreground" />
              <h3 className="font-semibold">No QR customer feedback yet</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Feedback will appear here when a customer rates their restaurant visit through the
                Tablo QR ordering page.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {rows.map((row) => (
                <article
                  key={row.id}
                  className="space-y-4 rounded-2xl border border-border bg-card p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">
                        {row.tableNumber != null ? `Table ${row.tableNumber}` : "QR customer"}
                      </h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Bill #{numericCodeFromId(row.billId!)} ·{" "}
                        {new Date(row.createdAtUtc).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                    </div>
                    <Badge variant="outline">{row.status}</Badge>
                  </div>
                  <div
                    aria-label={`Overall rating ${row.overallRating} out of 5`}
                    className="flex items-center gap-1"
                  >
                    {Array.from({ length: 5 }, (_, index) => (
                      <Star
                        key={index}
                        aria-hidden="true"
                        className={`size-4 ${index < row.overallRating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`}
                      />
                    ))}
                    <span className="ml-2 text-sm font-semibold">{row.overallRating} / 5</span>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 rounded-xl bg-muted p-3 text-center text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Food</dt>
                      <dd className="mt-1 font-semibold">{row.foodRating} / 5</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Service</dt>
                      <dd className="mt-1 font-semibold">{row.serviceRating} / 5</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Ambience</dt>
                      <dd className="mt-1 font-semibold">{row.ambianceRating} / 5</dd>
                    </div>
                  </dl>
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {row.comments || "This customer left ratings without a comment."}
                  </p>
                  {row.staffNotes && (
                    <p className="text-xs text-muted-foreground">Staff note: {row.staffNotes}</p>
                  )}
                  {row.status === "New" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => review.mutate(row.id)}
                      disabled={review.isPending}
                    >
                      Mark reviewed
                    </Button>
                  )}
                </article>
              ))}
            </div>
          )}
          {review.isError && (
            <p role="alert" className="text-sm text-destructive">
              Could not update feedback. {errorMessage(review.error)}
            </p>
          )}
        </>
      )}
    </section>
  );
}
