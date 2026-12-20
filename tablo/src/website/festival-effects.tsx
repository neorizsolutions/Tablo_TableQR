import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { festivalSettings, nextFestivalCheck, resolveFestival } from "./festival-calendar";
import type { Festival, FestivalEffect } from "./festival-calendar";
import "./festival-effects.css";

const FestivalContext = createContext<{ festival: Festival | null; visible: boolean }>({
  festival: null,
  visible: true,
});
function currentFestival() {
  const preview =
    import.meta.env.DEV && typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("festival")
      : null;
  return resolveFestival(
    new Date(),
    preview ? { ...festivalSettings, override: preview } : festivalSettings,
  );
}
export function FestivalProvider({ children }: { children: ReactNode }) {
  const [festival, setFestival] = useState(currentFestival);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let timer = 0;
    function refresh() {
      window.clearTimeout(timer);
      setFestival(currentFestival());
      setVisible(document.visibilityState === "visible");
      timer = window.setTimeout(refresh, nextFestivalCheck(new Date()));
    }
    function resume() {
      if (document.visibilityState === "visible") refresh();
      else setVisible(false);
    }
    refresh();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", refresh);
    window.addEventListener("popstate", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("popstate", refresh);
    };
  }, []);
  return (
    <FestivalContext.Provider value={{ festival, visible }}>{children}</FestivalContext.Provider>
  );
}

function Motif({ effect, snow = false }: { effect: FestivalEffect; snow?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false">
      {effect === "christmas" && !snow ? (
        <>
          <path
            d="M7 27C8 13 13 5 23 8c8 2 7 10 10 12l-6 5c-3-5-4-8-7-8-3 0-5 5-5 10Z"
            fill="#c63b42"
            stroke="#8d2830"
            strokeWidth="1"
          />
          <rect x="5" y="25" width="24" height="8" rx="4" fill="#fffdf6" stroke="#b8c4bc" />
          <circle cx="33" cy="20" r="4" fill="#fffdf6" stroke="#b8c4bc" />
        </>
      ) : effect === "christmas" ? (
        <path
          d="M20 5v30M7 12l26 16M7 28l26-16M15 8l5 5 5-5M15 32l5-5 5 5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      ) : effect === "diya" ? (
        <>
          <path d="M5 24h30c-3 10-9 12-15 12S8 34 5 24Z" fill="#bc7434" />
          <path d="M20 4c9 10 8 16 0 18-8-2-9-8 0-18Z" fill="#f3b63f" />
          <path d="M20 12c4 5 3 7 0 9-3-2-4-4 0-9Z" fill="#fff5c4" />
          <path d="M7 25q13 6 26 0" stroke="#e7b05a" strokeWidth="2" />
        </>
      ) : effect === "crescent" ? (
        <>
          <path d="M26 5a15 15 0 1 0 9 25A15 15 0 0 1 26 5Z" fill="#d0a344" />
          <path
            d="m31 7 1.6 4.4 4.4 1.6-4.4 1.6L31 19l-1.6-4.4L25 13l4.4-1.6Z"
            fill="currentColor"
          />
        </>
      ) : effect === "kite" ? (
        <>
          <path d="m20 3 14 12-12 16L7 18Z" fill="#e6ab45" />
          <path d="M20 3 22 31M7 18l27-3" stroke="#a85c34" strokeWidth="1.4" />
          <path d="m22 31 2 4-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      ) : effect === "tricolour" ? (
        <>
          <path d="M9 5h25v9H9Z" fill="#e7a05b" />
          <path d="M9 14h25v8H9Z" fill="#fffdf4" stroke="#cbd4cf" strokeWidth=".5" />
          <path d="M9 22h25v9H9Z" fill="#4b8b5b" />
          <circle cx="21.5" cy="18" r="2.8" stroke="#3a5794" />
          <path d="M9 5v30" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : effect === "leaf" ? (
        <>
          <path d="M7 31C4 15 14 4 34 6c1 18-10 29-27 25Z" fill="#68a16a" />
          <path
            d="M6 35 29 11M15 26l-1-10M23 18h7"
            stroke="#f0f3ce"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      ) : effect === "colours" ? (
        <>
          <path d="M4 25q4-15 12-8t-1 16Z" fill="#d77996" />
          <path d="M18 13Q29 1 34 13t-9 10Z" fill="#e4b64a" />
          <path d="M22 29q11-8 14 0t-10 7Z" fill="#77a98b" />
        </>
      ) : effect === "feather" ? (
        <>
          <path d="M9 34C6 15 20 2 31 5c10 13 0 28-22 29Z" fill="#4e917b" />
          <ellipse cx="23" cy="16" rx="7" ry="9" fill="#c1b154" />
          <ellipse cx="23" cy="16" rx="3.5" ry="5" fill="#315d85" />
          <path d="M7 37 23 17" stroke="#c1b154" strokeWidth="1.5" />
        </>
      ) : effect === "stars" ? (
        <path d="m20 3 4 12 13 5-13 4-4 13-4-13L3 20l13-5Z" fill="#d6ad55" />
      ) : (
        <>
          {[0, 60, 120, 180, 240, 300].map((angle) => (
            <ellipse
              key={angle}
              cx="20"
              cy="10"
              rx="5"
              ry="9"
              transform={`rotate(${angle} 20 20)`}
              fill={effect === "vishu" ? "#e7bc3d" : effect === "onam" ? "#df9f4b" : "#d8ac65"}
            />
          ))}
          {effect === "onam" && <circle cx="20" cy="20" r="10" fill="#ac5d74" />}
          <circle cx="20" cy="20" r={effect === "onam" ? 5 : 6} fill="#f8df83" />
        </>
      )}
    </svg>
  );
}
export function FestivalLogoAccent() {
  const { festival, visible } = useContext(FestivalContext);
  if (!festival) return null;
  return (
    <>
      <span
        className={`festival-logo-accent festival-logo-${festival.effect}`}
        data-festival={festival.id}
        aria-hidden="true"
      >
        <Motif effect={festival.effect} />
      </span>
      <span
        className="festival-logo-atmosphere"
        data-effect={festival.effect}
        data-playing={visible}
        aria-hidden="true"
      >
        {Array.from({ length: festival.effect === "christmas" ? 8 : 4 }, (_, index) => (
          <span key={index} className={`festival-logo-particle festival-particle-${index}`}>
            {festival.effect === "christmas" ? (
              <i />
            ) : (
              <Motif
                effect={
                  festival.effect === "crescent" || festival.effect === "diya"
                    ? "stars"
                    : festival.effect
                }
              />
            )}
          </span>
        ))}
      </span>
    </>
  );
}
export function FestivalHeroAccent() {
  const { festival, visible } = useContext(FestivalContext);
  const root = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!root.current || !festival) return;
    if (!("IntersectionObserver" in window)) {
      setInView(true);
      return;
    }
    const observer = new window.IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [festival]);
  if (!festival) return null;
  return (
    <div
      ref={root}
      key={festival.id}
      className="festival-hero-accent"
      data-festival={festival.id}
      data-effect={festival.effect}
      data-playing={visible && inView}
      aria-hidden="true"
    >
      {Array.from({ length: festival.effect === "christmas" ? 8 : 3 }, (_, index) => (
        <span key={index} className={`festival-hero-piece festival-piece-${index}`}>
          {festival.effect === "christmas" ? (
            <i />
          ) : (
            <Motif
              effect={
                festival.effect === "crescent" || festival.effect === "diya"
                  ? "stars"
                  : festival.effect
              }
            />
          )}
        </span>
      ))}
    </div>
  );
}
