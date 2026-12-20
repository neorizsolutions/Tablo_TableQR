export type CancellationOutcome = "NotCooked" | "KitchenWaste";

export function CancellationOutcomeField({
  value,
  onChange,
}: {
  value: CancellationOutcome | "";
  onChange: (value: CancellationOutcome | "") => void;
}) {
  return (
    <label className="block space-y-2 text-sm">
      <span className="font-semibold">Food outcome</span>
      <select
        aria-label="Food outcome"
        className="w-full rounded-lg border bg-background p-3 text-foreground"
        value={value}
        onChange={(e) => onChange(e.target.value as CancellationOutcome | "")}
      >
        <option value="">Choose what happened to the food</option>
        <option value="NotCooked">Not cooked</option>
        <option value="KitchenWaste">Cooked / wasted</option>
      </select>
      <span className="block text-xs text-muted-foreground">
        Not cooked releases reserved ingredients. Cooked / wasted records ingredient loss and cost.
        For a whole order, this applies to all remaining items. Cancel items separately if outcomes
        differ.
      </span>
    </label>
  );
}
