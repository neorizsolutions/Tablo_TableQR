import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/services/apiClient";

export type NotificationPreference = {
  soundEnabled: boolean;
  sound: string;
  volume: number;
  mutedKinds: string[];
};
export function NotificationPreferences({
  restaurantId,
  employeeId,
}: {
  restaurantId: string;
  employeeId: string;
}) {
  const client = useQueryClient();
  const key = ["notification-preferences", restaurantId, employeeId];
  const endpoint = `/restaurants/${restaurantId}/notifications/preferences`;
  const query = useQuery({
    queryKey: key,
    queryFn: () => apiClient<NotificationPreference>(endpoint),
  });
  const save = useMutation({
    mutationFn: (body: NotificationPreference) =>
      apiClient<NotificationPreference>(endpoint, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      void client.invalidateQueries({ queryKey: ["notifications", restaurantId, employeeId] });
    },
  });
  if (!query.data)
    return (
      <p role={query.isError ? "alert" : "status"} className="p-3 text-sm">
        {query.isError
          ? "Could not load notification preferences."
          : "Loading notification preferences..."}
        {query.isError && (
          <button className="ml-2 underline" onClick={() => void query.refetch()}>
            Retry
          </button>
        )}
      </p>
    );
  const values = query.data;
  const change = (patch: Partial<NotificationPreference>) =>
    save.mutate({ ...values, mutedKinds: values.mutedKinds ?? [], ...patch });
  return (
    <fieldset disabled={save.isPending} className="space-y-3 p-3 text-sm">
      <legend className="font-medium">Notification preferences</legend>
      <p className="text-xs text-muted-foreground">
        Saved for your account across devices. Enable audio from the bell on each device to allow
        playback. Hidden categories remain in server history.
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={values.soundEnabled}
          onChange={(e) => change({ soundEnabled: e.target.checked })}
        />
        Allow notification sounds
      </label>
      <div className="flex flex-wrap gap-3">
        <label>
          Sound{" "}
          <select
            aria-label="Alert sound"
            className="rounded border bg-background p-1"
            value={values.sound}
            onChange={(e) => change({ sound: e.target.value })}
          >
            <option value="chime">Order ringtone</option>
            <option value="school-bell">School bell</option>
            <option value="bell">Bell</option>
          </select>
        </label>
        <label>
          Volume{" "}
          <input
            key={values.volume}
            aria-label="Alert volume"
            type="range"
            min="0"
            max="100"
            defaultValue={values.volume}
            onPointerUp={(e) => change({ volume: Number(e.currentTarget.value) })}
            onKeyUp={(e) => change({ volume: Number(e.currentTarget.value) })}
          />
        </label>
      </div>
      <details>
        <summary className="cursor-pointer font-medium">Notification types</summary>
        {(
          [
            ["order", "New QR and staff orders"],
            ["assignment", "Waiter assignments"],
            ["ready", "Kitchen ready / awaiting service"],
            ["cancellation", "Cancellation requests and decisions"],
            ["stock", "Low inventory"],
            ["feedback", "Guest feedback"],
            ["system", "System alerts"],
          ] as const
        ).map(([kind, label]) => (
          <label className="mt-2 flex items-center gap-2" key={kind}>
            <input
              type="checkbox"
              checked={!values.mutedKinds?.includes(kind)}
              onChange={(e) =>
                change({
                  mutedKinds: e.target.checked
                    ? (values.mutedKinds ?? []).filter((k) => k !== kind)
                    : [...(values.mutedKinds ?? []), kind],
                })
              }
            />
            {label}
          </label>
        ))}
      </details>
      {save.isError && (
        <p role="alert" className="text-destructive">
          Preferences could not be saved. Please retry.
        </p>
      )}
      {save.isSuccess && (
        <p role="status" className="text-muted-foreground">
          Preferences saved.
        </p>
      )}
    </fieldset>
  );
}
