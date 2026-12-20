import { useState } from "react";
import type { RestaurantRating } from "@/hooks/use-customer-visit";

export function RestaurantFeedback({
  prompt,
  rate,
}: {
  prompt?: { eligible: boolean; rated: boolean };
  rate: (rating: RestaurantRating) => Promise<void>;
}) {
  const [ratings, setRatings] = useState({
    overallRating: 0,
    foodRating: 0,
    serviceRating: 0,
    ambianceRating: 0,
  });
  const [comments, setComments] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  if (!prompt?.eligible) return null;
  if (prompt.rated || sent)
    return (
      <p role="status" className="mt-4 rounded-xl bg-secondary p-3 text-sm">
        Thank you for rating your restaurant visit.
      </p>
    );
  return (
    <form
      aria-label="Restaurant feedback"
      className="mt-4 space-y-3 rounded-2xl border bg-card p-4 text-left text-sm text-foreground"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || Object.values(ratings).some((value) => !value)) return;
        setPending(true);
        setError("");
        try {
          await rate({ ...ratings, comments: comments.trim() });
          setSent(true);
        } catch (failure) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Could not save your feedback. Please try again.",
          );
        } finally {
          setPending(false);
        }
      }}
    >
      <h2 className="font-display text-lg font-semibold">How was your restaurant visit?</h2>
      <p className="text-xs text-muted-foreground">
        Optional feedback before you finish your bill. One rating per dining party; you can request
        or pay your bill without rating.
      </p>
      <fieldset disabled={pending} className="space-y-3">
        <legend className="sr-only">Rate your restaurant experience</legend>
        {(
          [
            ["overallRating", "Overall experience"],
            ["foodRating", "Food"],
            ["serviceRating", "Restaurant service"],
            ["ambianceRating", "Ambience"],
          ] as const
        ).map(([key, label]) => (
          <fieldset key={key}>
            <legend className="font-medium">{label}</legend>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((value) => (
                <label key={value} className="cursor-pointer">
                  <input
                    className="peer sr-only"
                    type="radio"
                    name={key}
                    aria-label={`${label}: ${value} ${value === 1 ? "star" : "stars"}`}
                    checked={ratings[key] === value}
                    onChange={() => setRatings((previous) => ({ ...previous, [key]: value }))}
                  />
                  <span
                    className={`grid h-11 w-11 place-items-center rounded-lg border peer-focus-visible:ring-2 peer-focus-visible:ring-primary ${ratings[key] === value ? "bg-primary text-primary-foreground" : "bg-background"}`}
                  >
                    {value}★
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <label className="block">
          Comment (optional)
          <textarea
            className="mt-1 w-full rounded-xl border bg-background p-3"
            maxLength={500}
            rows={2}
            value={comments}
            onChange={(event) => setComments(event.target.value)}
          />
        </label>
        <button
          disabled={pending || Object.values(ratings).some((value) => !value)}
          className="w-full rounded-full bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-60"
        >
          {pending ? "Sending…" : "Submit restaurant rating"}
        </button>
      </fieldset>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
