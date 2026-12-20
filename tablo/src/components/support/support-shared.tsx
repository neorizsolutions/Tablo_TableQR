import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatWaitingDuration } from "@/lib/support-state";
import type {
  SupportConnectionState,
  SupportConversationStatus,
} from "@/services/support";

export function SupportConnectionBadge({
  state,
  onReconnect,
}: {
  state: SupportConnectionState;
  onReconnect?: () => void;
}) {
  const meta = {
    connecting: {
      label: "Connecting",
      className: "border-amber-200 bg-amber-50 text-amber-800",
      icon: RefreshCw,
      spin: true,
    },
    connected: {
      label: "Live",
      className: "border-emerald-200 bg-emerald-50 text-emerald-700",
      icon: Wifi,
      spin: false,
    },
    reconnecting: {
      label: "Reconnecting",
      className: "border-amber-200 bg-amber-50 text-amber-800",
      icon: RefreshCw,
      spin: true,
    },
    offline: {
      label: "Offline (Fallback sync)",
      className: "border-rose-200 bg-rose-50 text-rose-700",
      icon: WifiOff,
      spin: false,
    },
    revoked: {
      label: "Access Revoked",
      className: "border-destructive/40 bg-destructive/10 text-destructive",
      icon: AlertTriangle,
      spin: false,
    },
  }[state];

  const Icon = meta.icon;

  return (
    <div className="flex items-center gap-2">
      <Badge
        variant="outline"
        data-testid="support-connection-status"
        className={`gap-1.5 text-xs font-medium ${meta.className}`}
      >
        <Icon className={`h-3 w-3 ${meta.spin ? "animate-spin" : ""}`} />
        <span>{meta.label}</span>
      </Badge>
      {onReconnect && state !== "revoked" && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onReconnect}
          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
          title="Sync and reconnect live updates"
        >
          <RefreshCw className="mr-1 h-3 w-3" />
          Sync
        </Button>
      )}
    </div>
  );
}

export function SupportStatusBadge({
  status,
  isEscalated,
}: {
  status: SupportConversationStatus;
  isEscalated?: boolean;
}) {
  const statusConfig = {
    AwaitingSupport: {
      label: "Awaiting Support",
      className: "border-amber-200 bg-amber-50 text-amber-800",
      icon: Clock,
    },
    AwaitingRestaurant: {
      label: "Awaiting Restaurant",
      className: "border-blue-200 bg-blue-50 text-blue-700",
      icon: Clock,
    },
    Resolved: {
      label: "Resolved",
      className: "border-emerald-200 bg-emerald-50 text-emerald-700",
      icon: CheckCircle2,
    },
  }[status];

  const Icon = statusConfig.icon;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant="outline" className={`gap-1 text-[11px] font-semibold ${statusConfig.className}`}>
        <Icon className="h-3 w-3" />
        {statusConfig.label}
      </Badge>
      {isEscalated && status === "AwaitingSupport" && (
        <Badge
          variant="outline"
          className="gap-1 border-rose-300 bg-rose-50 text-[11px] font-bold text-rose-700"
        >
          <AlertTriangle className="h-3 w-3" />
          Escalated (10m+)
        </Badge>
      )}
    </div>
  );
}

export function LiveWaitingTimer({ sinceUtc }: { sinceUtc?: string | null }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!sinceUtc) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sinceUtc]);

  if (!sinceUtc) return null;
  return <span>{formatWaitingDuration(sinceUtc, nowMs)}</span>;
}

export function formatSupportTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export type SupportDateRange = "all" | "today" | "7d" | "custom";

function toIstYmd(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function matchesSupportDateFilter(
  iso: string | null | undefined,
  range: SupportDateRange,
  customDate?: string,
): boolean {
  if (range === "all") return true;
  if (!iso) return false;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return false;

  if (range === "today") {
    return toIstYmd(dt) === toIstYmd(new Date());
  }
  if (range === "7d") {
    const diffMs = Date.now() - dt.getTime();
    return diffMs >= -86400000 && diffMs <= 7 * 86400000;
  }
  if (range === "custom" && customDate) {
    return toIstYmd(dt) === customDate;
  }
  return true;
}

export async function compressSupportImage(file: File, maxDim = 1024): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (PNG, JPG, WebP).");
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Invalid image file."));
    image.src = dataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function SupportAttachmentPreview({ url }: { url?: string | null }) {
  const [open, setOpen] = useState(false);
  if (!url) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 block overflow-hidden rounded-lg border border-black/10 bg-black/5 transition hover:opacity-90"
        title="Click to enlarge image"
      >
        <img
          src={url}
          alt="Support attachment"
          className="max-h-48 max-w-full object-contain"
        />
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setOpen(false)}
        >
          <img
            src={url}
            alt="Support attachment full"
            className="max-h-[90vh] max-w-[90vw] rounded-xl bg-white object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
