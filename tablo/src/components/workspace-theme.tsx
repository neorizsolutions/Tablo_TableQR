import { useEffect, useState, type ReactNode } from "react";

export type WorkspaceTheme = "default" | "light" | "dark";
export const WORKSPACE_THEME_KEY = "tablo-workspace-theme-v1";

export function readWorkspaceTheme(value: string | null): WorkspaceTheme {
  return value === "light" || value === "dark" ? value : "default";
}

function savedTheme(): WorkspaceTheme {
  try {
    return readWorkspaceTheme(localStorage.getItem(WORKSPACE_THEME_KEY));
  } catch {
    return "default";
  }
}

export function WorkspaceThemeScope({
  children,
  title,
  restaurantName,
  actions,
  breadcrumb,
  profile,
  scrollPage = false,
}: {
  children: ReactNode;
  title?: string;
  restaurantName?: string;
  actions?: ReactNode;
  breadcrumb?: string;
  profile?: ReactNode;
  scrollPage?: boolean;
}) {
  const [theme, setTheme] = useState(savedTheme);
  useEffect(() => {
    const previous = document.body.getAttribute("data-app-theme");
    const apply = () => {
      const next = savedTheme();
      setTheme(next);
      document.body.dataset.appTheme = next;
    };
    apply();
    const storage = (event: StorageEvent) => {
      if (event.key === WORKSPACE_THEME_KEY || event.key === null) apply();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("tablo-workspace-theme", apply);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("tablo-workspace-theme", apply);
      if (previous === null) delete document.body.dataset.appTheme;
      else document.body.setAttribute("data-app-theme", previous);
    };
  }, []);

  function changeTheme(next: WorkspaceTheme) {
    setTheme(next);
    document.body.dataset.appTheme = next;
    try {
      localStorage.setItem(WORKSPACE_THEME_KEY, next);
    } catch {
      // Theme changes still work for this workspace when storage is unavailable.
    }
  }

  return (
    <div className="flex h-dvh min-w-0 flex-col overflow-hidden bg-background text-foreground">
      <div className="flex shrink-0 items-center gap-2 border-b bg-card px-4 py-2 text-xs">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">
            {restaurantName || "Tablo workspace"}
            {breadcrumb && <span className="hidden sm:inline"> / {breadcrumb}</span>}
          </p>
          <p className="truncate text-sm font-semibold">{title || "Workspace"}</p>
        </div>
        {actions}
        <label htmlFor="workspace-theme" className="hidden text-muted-foreground sm:block">
          Appearance
        </label>
        <select
          id="workspace-theme"
          aria-label="Workspace theme"
          value={theme}
          onChange={(e) => changeTheme(readWorkspaceTheme(e.target.value))}
          className="h-8 rounded-md border border-input bg-background px-2 text-foreground"
        >
          <option value="default">Default</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
        {profile}
      </div>
      {scrollPage ? <div className="min-h-0 flex-1 overflow-auto">{children}</div> : children}
    </div>
  );
}
