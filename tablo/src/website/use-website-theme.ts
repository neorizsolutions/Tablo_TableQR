import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

export type WebsiteTheme = "default" | "light" | "dark";

export function useWebsiteTheme() {
  const [theme, setTheme] = useState<WebsiteTheme>(() => {
    try {
      const saved = localStorage.getItem("tablo-website-theme");
      return saved === "dark" || saved === "light" ? saved : "default";
    } catch {
      return "default";
    }
  });
  const activeTransition = useRef<ReturnType<Document["startViewTransition"]> | null>(null);
  const requestedTheme = useRef(theme);
  useEffect(
    () => () => {
      activeTransition.current?.skipTransition();
      delete document.documentElement.dataset.tabloThemeTransition;
    },
    [],
  );

  const changeTheme = useCallback((value: WebsiteTheme) => {
    if (value === requestedTheme.current) return;
    requestedTheme.current = value;
    const apply = () => {
      if (requestedTheme.current !== value) return;
      flushSync(() => setTheme(value));
      try {
        localStorage.setItem("tablo-website-theme", value);
      } catch {
        /* Storage is optional. */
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
    const control = document.querySelector("header .web-theme")?.getBoundingClientRect();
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
  }, []);
  return { theme, changeTheme };
}
