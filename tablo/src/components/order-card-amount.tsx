import type { Order } from "@/types";
import { formatINR } from "@/lib/mock-data";

export function OrderCardAmount({ status, total }: Pick<Order, "status" | "total">) {
  const noCharge = status === "cancelled" || status === "rejected";
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-display text-base font-bold">{formatINR(noCharge ? 0 : total)}</span>
      {noCharge && <span className="text-xs text-muted-foreground">No charge</span>}
    </div>
  );
}
