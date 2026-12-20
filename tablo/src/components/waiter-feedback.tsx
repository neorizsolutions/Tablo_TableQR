import { useState } from "react";
import { Star } from "lucide-react";
import type { RatingPrompt } from "@/hooks/use-customer-visit";

type Rate = (prompt: RatingPrompt, stars: number, comment: string) => Promise<void>;

export function WaiterFeedback({ prompts, rate }: { prompts?: RatingPrompt[]; rate: Rate }) {
  if (!prompts?.length) return null;
  return (
    <section aria-label="Waiter feedback" className="mt-4 space-y-3 text-left text-foreground">
      {prompts.map((prompt) => (
        <RatingCard key={prompt.orderId + prompt.assignedAtUtc} prompt={prompt} rate={rate} />
      ))}
    </section>
  );
}

function RatingCard({ prompt, rate }: { prompt: RatingPrompt; rate: Rate }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  if (sent || prompt.rated)
    return (
      <p role="status" className="rounded-xl bg-secondary p-3 text-sm">
        Thank you for rating the service for order #{prompt.orderNumber}.
      </p>
    );
  return (
    <form
      className="rounded-2xl border bg-card p-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!stars || pending) return;
        setPending(true);
        setError("");
        try {
          await rate(prompt, stars, comment.trim());
          setSent(true);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Unable to save your rating. Try again.");
        } finally {
          setPending(false);
        }
      }}
    >
      <fieldset disabled={pending}>
        <legend className="break-words font-semibold">
          How was the service from {prompt.waiterName}?
        </legend>
        <p className="mt-1 text-xs text-muted-foreground">
          Order #{prompt.orderNumber} · One rating per party for this order
        </p>
        <div className="my-2 flex">
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} className="min-w-0 cursor-pointer">
              <input
                className="peer sr-only"
                type="radio"
                name={"stars-" + prompt.orderId}
                value={value}
                aria-label={value === 1 ? "1 star" : value + " stars"}
                checked={stars === value}
                onChange={() => setStars(value)}
              />
              <span className="grid h-11 w-10 max-w-full place-items-center rounded-lg peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
                <Star
                  aria-hidden="true"
                  className={
                    value <= stars
                      ? "h-7 w-7 fill-amber-400 text-amber-500"
                      : "h-7 w-7 text-muted-foreground"
                  }
                />
              </span>
            </label>
          ))}
        </div>
        {stars > 0 && (
          <>
            <label className="block text-xs">
              Comment for the restaurant (optional)
              <textarea
                rows={2}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="mt-2 w-full rounded-xl border bg-background p-3 text-sm"
              />
            </label>
            <button className="mt-2 w-full rounded-full bg-primary px-3 py-3 font-semibold text-primary-foreground disabled:opacity-60">
              {pending ? "Sending…" : "Submit rating"}
            </button>
          </>
        )}
        {error && (
          <p role="alert" className="mt-2 text-destructive">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}
