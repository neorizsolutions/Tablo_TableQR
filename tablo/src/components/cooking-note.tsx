import { useState } from "react";
import { PenLine } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { noteLimit, spiceChoice, spiceLevels, withSpice } from "@/lib/cooking-notes";

export function CookingNoteField({
  value,
  change,
}: {
  value: string;
  change: (value: string) => void;
}) {
  return (
    <div className="space-y-2 text-left">
      <label className="block text-xs font-semibold">
        Cooking note (optional)
        <input
          type="text"
          placeholder="e.g. Less salt, no onions"
          value={value}
          maxLength={noteLimit}
          onChange={(e) => change(e.target.value)}
          className="mt-2 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-normal text-foreground"
        />
      </label>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Spice preference">
        {spiceLevels.map((level) => {
          const next = withSpice(value, level);
          return (
            <button
              type="button"
              key={level}
              aria-pressed={spiceChoice(value) === level}
              disabled={next.length > noteLimit}
              onClick={() => change(next)}
              className="rounded-full border px-3 py-2 text-xs font-medium aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50"
            >
              {level}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        The kitchen will try to accommodate your request.
      </p>
    </div>
  );
}

export function CookingNoteEditor({
  name,
  quantity,
  note,
  disabled,
  save,
}: {
  name: string;
  quantity: number;
  note?: string;
  disabled: boolean;
  save: (value: string, one: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [one, setOne] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setValue(note ?? "");
          setOne(false);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={(note ? "Edit note for " : "Add note for ") + name}
          className="inline-flex items-center gap-1 py-1.5 text-xs font-semibold text-primary disabled:opacity-50"
        >
          <PenLine className="h-3 w-3" />
          {note ? "Edit note" : "Add note"}
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl p-5">
        <DialogTitle className="break-words pr-6">{name}</DialogTitle>
        <DialogDescription>
          {quantity === 1 ? "For this portion" : quantity + " portions in this line"}
        </DialogDescription>
        <CookingNoteField value={value} change={setValue} />
        {quantity > 1 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={one} onChange={(e) => setOne(e.target.checked)} />
            Apply to just one portion
          </label>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {note && (
            <button
              type="button"
              disabled={disabled}
              className="mr-auto text-sm text-destructive"
              onClick={() => {
                save("", one);
                setOpen(false);
              }}
            >
              Remove note
            </button>
          )}
          <button
            type="button"
            disabled={disabled || (!note && !value.trim())}
            className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            onClick={() => {
              save(value, one);
              setOpen(false);
            }}
          >
            Save note
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
