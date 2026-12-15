import { NotificationPreferences } from "./notification-preferences";
import { useEffect, useRef, useState } from "react";
import { HubConnectionBuilder, HubConnectionState } from "@microsoft/signalr";
import { Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, Check, Volume2, VolumeX } from "lucide-react";
import { API_BASE_URL, apiClient } from "@/services/apiClient";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "./ui/sheet";

export function NotificationCentre({
  restaurantId,
  employeeId,
  manager: _manager = false,
}: {
  restaurantId: string;
  employeeId: string;
  manager?: boolean;
}) {
  const client = useQueryClient();
  const { user } = useAuth();
  const endpoint = `/restaurants/${restaurantId}/notifications`;
  const [page, setPage] = useState(1);
  const feed = useQuery({
    queryKey: ["notifications", restaurantId, employeeId, page],
    queryFn: () =>
      apiClient<{
        items: {
          id: string;
          title: string;
          kind: string;
          createdAtUtc: string;
          read: boolean;
          requiredMenuId: string;
        }[];
        unread: number;
        total: number;
      }>(`${endpoint}?page=${page}`),
    refetchInterval: 10000,
    retry: 1,
  });
  const preferences = useQuery({
    queryKey: ["notification-preferences", restaurantId, employeeId],
    queryFn: () =>
      apiClient<{ soundEnabled: boolean; volume: number; sound: string; mutedKinds: string[] }>(
        `${endpoint}/preferences`,
      ),
    refetchInterval: 30000,
  });
  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connection = new HubConnectionBuilder()
      .withUrl(API_BASE_URL.replace(/\/api\/?$/, "/hubs/order"), {
        accessTokenFactory: () => localStorage.getItem("tablo_token") ?? "",
      })
      .withAutomaticReconnect()
      .build();
    const refresh = () => {
      void client.invalidateQueries({ queryKey: ["notifications", restaurantId, employeeId] });
    };
    const join = async () => {
      if (!stopped) {
        await connection.invoke("JoinNotificationGroup");
        refresh();
      }
    };
    const start = async () => {
      if (stopped) return;
      try {
        if (connection.state !== HubConnectionState.Connected) await connection.start();
        if (stopped) {
          await connection.stop();
          return;
        }
        await join();
      } catch {
        if (!stopped) retry = setTimeout(() => void start(), 10000);
      }
    };
    connection.on("NotificationsChanged", refresh);
    connection.onreconnected(() => {
      void join().catch(() => {
        /* Polling remains available. */
      });
    });
    connection.onclose(() => {
      if (!stopped) retry = setTimeout(() => void start(), 10000);
    });
    void start();
    return () => {
      stopped = true;
      clearTimeout(retry);
      void connection.stop();
    };
  }, [client, restaurantId, employeeId]);
  function destination(menu: string) {
    if (menu === "inventory-stock")
      return { to: "/inventory" as const, search: { tab: "ingredients" } };
    if (menu === "crm-loyalty") return { to: "/admin" as const, search: { tab: "crm" } };
    if (menu === "staff-management") return { to: "/staff" as const };
    if (menu === "overview") return { to: "/" as const };
    if (user?.role === "Cashier") return { to: "/cashier" as const };
    return {
      to: "/dashboard" as const,
      search: { tab: user?.role === "Kitchen" ? "kitchen" : "floor" },
    };
  }
  const [allOpen, setAllOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef(new Set<string>());
  const alerts = (feed.data?.items ?? []).map((item) => ({
    ...item,
    key: item.id,
    text: item.title,
  }));
  const read = alerts.filter((item) => item.read).map((item) => item.key);
  const unread = feed.data?.unread ?? 0;
  const keys = alerts.map((alert) => alert.key).join("|");
  const initialized = useRef(false);
  useEffect(() => {
    const incoming = keys ? keys.split("|") : [];
    if (page !== 1 || !feed.data) return;
    const fresh = incoming.some((key) => !seen.current.has(key));
    for (const key of incoming) {
      seen.current.add(key);
    }
    const shouldPlay = initialized.current && fresh;
    initialized.current = true;
    if (
      shouldPlay &&
      sound &&
      preferences.data?.soundEnabled &&
      preferences.data.volume > 0 &&
      audio.current?.state === "running"
    ) {
      const context = audio.current;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.frequency.value = preferences.data?.sound === "bell" ? 880 : 660;
      gain.gain.setValueAtTime((preferences.data?.volume ?? 40) / 1000, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.15);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.15);
    }
  }, [
    keys,
    sound,
    preferences.data?.sound,
    preferences.data?.volume,
    preferences.data?.soundEnabled,
    page,
    feed.data,
  ]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  async function markRead(keysToRead: string[], all = false) {
    try {
      await Promise.all(
        all
          ? [apiClient(`${endpoint}/read-all`, { method: "PUT" })]
          : keysToRead.map((key) => apiClient(`${endpoint}/${key}/read`, { method: "PUT" })),
      );
      await feed.refetch();
    } catch {
      toast.error("Could not save read state. Please retry.");
    }
  }
  async function savePreference(
    values: Partial<{ soundEnabled: boolean; volume: number; sound: string; mutedKinds: string[] }>,
  ) {
    try {
      await apiClient(`${endpoint}/preferences`, {
        method: "PUT",
        body: JSON.stringify({
          soundEnabled: preferences.data?.soundEnabled ?? false,
          volume: preferences.data?.volume ?? 40,
          sound: preferences.data?.sound ?? "chime",
          mutedKinds: preferences.data?.mutedKinds ?? [],
          ...values,
        }),
      });
      await preferences.refetch();
      await feed.refetch();
    } catch {
      toast.error("Could not save notification preferences.");
    }
  }
  const soundEnabledHere = sound && preferences.data?.soundEnabled === true;
  async function toggleSound() {
    if (soundEnabledHere) {
      setSound(false);
      await savePreference({ soundEnabled: false });
      return;
    }
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      setSound(audio.current.state === "running");
      await savePreference({ soundEnabled: true });
    } catch {
      setSound(false);
    }
  }
  function list(limit?: number) {
    if (feed.isError)
      return (
        <p role="alert" className="p-4 text-sm text-destructive">
          Alerts could not load.{" "}
          <button
            className="underline"
            onClick={() => {
              void feed.refetch();
            }}
          >
            Try again
          </button>
        </p>
      );
    if (feed.isPending)
      return (
        <p role="status" className="p-4 text-sm text-muted-foreground">
          Loading alerts…
        </p>
      );
    if (!alerts.length)
      return (
        <div className="px-4 py-8 text-center">
          <Bell className="mx-auto mb-2 size-5 text-muted-foreground" />
          <p className="text-sm font-medium">You're all caught up</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Authorised restaurant events will appear here.
          </p>
        </div>
      );
    return (
      <ul className="divide-y">
        {alerts.slice(0, limit).map((alert) => (
          <li
            key={alert.key}
            className={`flex items-start gap-2 p-3 ${read.includes(alert.key) ? "" : "bg-primary/5"}`}
          >
            <div className="min-w-0 flex-1">
              <Link
                {...destination(alert.requiredMenuId)}
                onClick={() => {
                  markRead([alert.key]);
                  setAllOpen(false);
                  setRecentOpen(false);
                }}
                className="block text-sm font-medium hover:underline"
              >
                {alert.text}
              </Link>
              <p className="mt-1 text-xs text-muted-foreground">
                {read.includes(alert.key) ? "Read" : "Unread"}
                {" � "}
                <time dateTime={alert.createdAtUtc}>
                  {new Date(alert.createdAtUtc).toLocaleString("en-IN")}
                </time>
              </p>
            </div>
            {!read.includes(alert.key) && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Mark ${alert.text} as read`}
                onClick={() => markRead([alert.key])}
              >
                <Check className="size-4" />
              </Button>
            )}
          </li>
        ))}
      </ul>
    );
  }
  const controls = (
    <div className="flex items-center justify-between gap-2 border-b p-3">
      <Button size="sm" variant="ghost" disabled={!unread} onClick={() => void markRead([], true)}>
        Mark all as read
      </Button>
      <Button
        size="icon"
        variant="ghost"
        disabled={!preferences.data}
        aria-label={soundEnabledHere ? "Mute alert sounds" : "Enable alert sounds"}
        aria-pressed={soundEnabledHere}
        onClick={() => void toggleSound()}
      >
        {soundEnabledHere ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
      </Button>
    </div>
  );
  return (
    <>
      <Popover open={recentOpen} onOpenChange={setRecentOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={`Notifications, ${unread} unread`}
          >
            <Bell className="size-4" />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[360px] max-w-[calc(100vw-2rem)] p-0">
          <div className="p-3">
            <h2 className="text-sm font-semibold">Notifications</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Active alerts · read state on this device
            </p>
          </div>
          {controls}
          <div className="max-h-[50dvh] overflow-y-auto">{list(5)}</div>
          <Button
            variant="ghost"
            className="w-full rounded-none border-t"
            onClick={() => {
              setRecentOpen(false);
              setAllOpen(true);
            }}
          >
            View all alerts ({feed.data?.total ?? 0})
          </Button>
        </PopoverContent>
      </Popover>
      <Sheet open={allOpen} onOpenChange={setAllOpen}>
        <SheetContent className="flex flex-col gap-0 p-0">
          <SheetHeader className="p-5">
            <SheetTitle>Notification centre</SheetTitle>
            <SheetDescription>
              Restaurant event history. Read state and sound preferences sync across devices. Enable
              audio on each device to allow playback.
            </SheetDescription>
          </SheetHeader>
          {controls}
          <div className="max-h-[35dvh] overflow-y-auto border-b">
            <NotificationPreferences restaurantId={restaurantId} employeeId={employeeId} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{list()}</div>
          <div className="flex items-center justify-between border-t p-3">
            <Button variant="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <span>Page {page}</span>
            <Button
              variant="ghost"
              disabled={page * 50 >= (feed.data?.total ?? 0)}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
