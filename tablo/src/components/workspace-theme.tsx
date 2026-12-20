import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import "@/styles/theme-transition.css";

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
  const requestedTheme = useRef(theme);
  const activeTransition = useRef<ReturnType<Document["startViewTransition"]> | null>(null);
  useEffect(() => {
    const previous = document.body.getAttribute("data-app-theme");
    const apply = () => {
      const next = savedTheme();
      setTheme(next);
      requestedTheme.current = next;
      document.body.dataset.appTheme = next;
    };
    apply();
    const storage = (event: StorageEvent) => {
      if (event.key === WORKSPACE_THEME_KEY || event.key === null) apply();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("tablo-workspace-theme", apply);
    return () => {
      activeTransition.current?.skipTransition();
      delete document.documentElement.dataset.tabloThemeTransition;
      window.removeEventListener("storage", storage);
      window.removeEventListener("tablo-workspace-theme", apply);
      if (previous === null) delete document.body.dataset.appTheme;
      else document.body.setAttribute("data-app-theme", previous);
    };
  }, []);

  function changeTheme(next: WorkspaceTheme) {
    if (next === requestedTheme.current) return;
    requestedTheme.current = next;
    const apply = () => {
      if (requestedTheme.current !== next) return;
      flushSync(() => setTheme(next));
      document.body.dataset.appTheme = next;
      try {
        localStorage.setItem(WORKSPACE_THEME_KEY, next);
      } catch {
        // Theme changes still work when storage is unavailable.
      }
    };
    activeTransition.current?.skipTransition();
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !document.startViewTransition ||
      document.visibilityState !== "visible"
    ) {
      apply();
      return;
    }
    const control = document.getElementById("workspace-theme")?.getBoundingClientRect();
    const x = control ? control.left + control.width / 2 : window.innerWidth / 2;
    const y = control ? control.top + control.height / 2 : 40;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    const root = document.documentElement;
    root.style.setProperty("--theme-origin-x", `${x}px`);
    root.style.setProperty("--theme-origin-y", `${y}px`);
    root.style.setProperty("--theme-reveal-radius", `${radius}px`);
    root.dataset.tabloThemeTransition = "true";
    try {
      const transition = document.startViewTransition(apply);
      activeTransition.current = transition;
      void transition.ready.catch(() => undefined);
      void transition.finished
        .catch(() => undefined)
        .finally(() => {
          if (activeTransition.current !== transition) return;
          activeTransition.current = null;
          delete root.dataset.tabloThemeTransition;
          root.style.removeProperty("--theme-origin-x");
          root.style.removeProperty("--theme-origin-y");
          root.style.removeProperty("--theme-reveal-radius");
        });
    } catch {
      delete root.dataset.tabloThemeTransition;
      apply();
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
