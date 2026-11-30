import { useRef, useState } from "react";
import { Users, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CustomerPartySetup({ restaurant, table, enroll }: {
  restaurant: string; table: string;
  enroll: (path: string, body: unknown) => Promise<void>;
}) {
  const [mode, setMode] = useState("whole");
  const [count, setCount] = useState("2");
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const intent = useRef<{ hash: string; operationId: string } | null>(null);
  async function start() {
    if (mode === "separate" && !/^[1-9]$/.test(label)) {
      setError("Choose a group number from 1 to 9.");
      return;
    }
    setBusy(true); setError("");
    try {
      if (mode === "join") await enroll("join", { code });
      else {
        const body = { wholeTable: mode === "whole", guestCount: Number(count), groupLabel: label.toUpperCase() };
        const hash = JSON.stringify(body);
        if (intent.current?.hash !== hash) intent.current = { hash, operationId: crypto.randomUUID() };
        await enroll("start", { ...body, operationId: intent.current.operationId });
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start your party."); }
    finally { setBusy(false); }
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-secondary/40 p-4">
      <section className="w-full max-w-md rounded-3xl border bg-card p-6 shadow-card">
        <QrCode className="mb-4 h-9 w-9 text-primary" />
        <p className="text-sm text-muted-foreground">{restaurant} · {table}</p>
        <h1 className="mt-2 font-display text-2xl font-bold">Who are you dining with?</h1>
        <div className="my-5 space-y-2">
          {[["whole", "Our party uses the whole table"], ["separate", "We’re a separate party at this table"], ["join", "Join our existing bill"]].map(([value, title]) => (
            <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-medium ${mode === value ? "border-primary bg-primary/5" : ""}`}>
              <input type="radio" name="party" value={value} checked={mode === value} disabled={busy} onChange={() => { setMode(value); setError(""); }} className="accent-emerald-600" />
              {title}
            </label>
          ))}
        </div>
        {mode === "join" ? (
          <label className="grid gap-2 text-sm">Private party code
            <Input value={code} onChange={e => setCode(e.target.value.toUpperCase())} disabled={busy} maxLength={10} autoComplete="off" placeholder="Code from your waiter or party" />
          </label>
        ) : (
          <div className="space-y-4">
            <label className="grid gap-2 text-sm">Guests in your party
              <Input type="number" min="1" max="100" value={count} disabled={busy} onChange={e => setCount(e.target.value)} />
            </label>
            {mode === "separate" && <label className="grid gap-2 text-sm">Group number (1–9)
              <Input type="number" min="1" max="9" step="1" inputMode="numeric" value={label} disabled={busy} onChange={e => setLabel(e.target.value)} placeholder="1–9" />
            </label>}
            <p className="text-xs text-muted-foreground">You have three minutes to place your first order. Once staff accept it, you can keep adding items until you request your bill.</p>
          </div>
        )}
        {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        <Button className="mt-5 w-full rounded-full" disabled={busy} onClick={() => void start()}><Users className="mr-2 h-4 w-4" />{busy ? "Starting…" : mode === "join" ? "Join our bill" : "Start ordering"}</Button>
      </section>
    </main>
  );
}
