import { Link } from "@tanstack/react-router";
import { AlertCircle, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  status?: number;
  failed: boolean;
  checking: boolean;
  onRetry: () => void;
}

export function MarketplaceConnectionState({ status, failed, checking, onRetry }: Props) {
  const setupRequired = status === 404;
  const restricted = status === 401 || status === 403;
  const title = restricted
    ? "Marketplace access unavailable"
    : setupRequired
      ? "Marketplace setup required"
      : failed
        ? "Marketplace connection could not be checked"
        : "No marketplace stores connected";

  return (
    <section
      aria-labelledby="marketplace-connection-title"
      className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="flex items-start gap-3">
        {failed && !setupRequired ? (
          <AlertCircle className="mt-1 size-5 shrink-0 text-destructive" />
        ) : (
          <ShoppingBag className="mt-1 size-5 shrink-0 text-primary" />
        )}
        <div className="space-y-2">
          <h2 id="marketplace-connection-title" className="text-xl font-semibold">
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">
            {restricted
              ? "Your session or permissions do not allow this connection check. Sign in again or contact your restaurant administrator."
              : setupRequired
                ? "Automatic marketplace ordering is not enabled in this workspace yet. Swiggy and Zomato connections cannot be verified here until integration setup is completed."
                : failed
                  ? "We could not load the connection details. This does not confirm that your stores are disconnected. Try checking again."
                  : "No connected stores were returned. Complete integration setup before using automatic order import or marketplace status updates."}
          </p>
        </div>
      </div>
      {(!failed || setupRequired) && (
        <div className="space-y-3 rounded-xl bg-muted/40 p-4">
          <h3 className="font-semibold">What is needed to connect</h3>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
            <li>
              Approved POS integration access for your Swiggy or Zomato merchant account, directly
              or through an integration provider.
            </li>
            <li>
              Tablo integration setup, including a secure partner connection and matching
              restaurant, outlet and menu identifiers.
            </li>
            <li>
              A controlled test of order import, duplicate handling, kitchen routing and status
              updates before enabling automatic intake.
            </li>
          </ol>
          <p className="text-sm text-muted-foreground">
            Keep partner passwords and API secrets out of chat. Connection details should be
            configured securely during setup.
          </p>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        For now, record marketplace orders manually in Parcel Counter using the partner order
        reference. Automatic import and partner status updates are unavailable here.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/admin" search={{ tab: "parcel" }}>
            Open Parcel Counter
          </Link>
        </Button>
        <Button variant="outline" disabled={checking} onClick={onRetry}>
          {checking ? "Checking connection…" : "Check connection again"}
        </Button>
      </div>
    </section>
  );
}
