import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-xs font-medium text-muted-foreground">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function MetricCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{label}</span>
        {icon}
      </div>
      <p className="mt-2 break-words text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

const statusTones = {
  neutral: "bg-muted text-muted-foreground",
  success: "bg-success/15 text-success",
  pending: "bg-warning/15 text-warning",
  error: "bg-destructive/10 text-destructive",
  information: "bg-primary-soft text-primary",
};

export function StatusBadge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: keyof typeof statusTones;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium",
        statusTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="Search and filters"
      className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3"
    >
      {children}
    </div>
  );
}

export function CollectionState({
  loading,
  error,
  empty,
  noun,
  retry,
}: {
  loading?: boolean;
  error?: boolean;
  empty?: boolean;
  noun: string;
  retry?: () => void;
}) {
  if (!loading && !error && !empty) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      className="rounded-xl border border-dashed bg-card px-4 py-8 text-center text-sm"
    >
      <p className={error ? "font-medium text-destructive" : "font-medium text-foreground"}>
        {loading
          ? `Loading ${noun}…`
          : error
            ? `${noun[0].toUpperCase() + noun.slice(1)} could not load`
            : `No ${noun} to show`}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {loading
          ? "Please wait while your workspace updates."
          : error
            ? "Your data is unavailable. Try loading it again."
            : "Adjust your search or add a record to get started."}
      </p>
      {error && retry && (
        <button
          type="button"
          onClick={retry}
          className="mt-3 rounded-md border px-3 py-2 font-medium"
        >
          Try again
        </button>
      )}
    </div>
  );
}
