import { useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, Pause, Play, Receipt, X } from "lucide-react";
import "./admin-hero.css";

const screens = [
  {
    id: "overview",
    name: "Admin overview",
    description: "Meal shifts, sales, settlement methods and floor operations.",
    alt: "Actual Tablo restaurant admin overview with daily sales, meal shifts, payment methods and operations cards",
    width: 1440,
    height: 900,
  },
  {
    id: "billing",
    name: "POS & billing",
    description: "Dining groups, bill items and payment collection.",
    alt: "Actual Tablo cashier screen with a dining group bill, split-bill controls and cash, UPI, card and mixed payment options",
    width: 1440,
    height: 930,
  },
  {
    id: "kitchen",
    name: "Kitchen queue",
    description: "Preparation queues, ticket details and service status.",
    alt: "Actual Tablo kitchen production queue with order tickets, preparation status and table details",
    width: 1400,
    height: 900,
  },
  {
    id: "inventory",
    name: "Inventory & stock",
    description: "Ingredient quantities, unit costs and stock thresholds.",
    alt: "Actual Tablo inventory interface listing ingredients, unit costs, quantities and stock thresholds",
    width: 1400,
    height: 900,
  },
] as const;

function ScreenImage({
  index,
  large = false,
  priority = false,
}: {
  index: number;
  large?: boolean;
  priority?: boolean;
}) {
  const screen = screens[index];
  // Native lossless UI files are smaller than their antialiased, resized versions.
  // Always preserve the original pixels, including on high-density displays.
  return (
    <picture>
      <img
        src={`/media/admin/${screen.id}-${screen.width}-v2.webp`}
        data-preview-size={large ? "expanded" : "hero"}
        width={screen.width}
        height={screen.height}
        alt={screen.alt}
        decoding="async"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
      />
    </picture>
  );
}

export function AdminDashboardHero() {
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [inView, setInView] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [visited, setVisited] = useState<number[]>([0]);
  const [loaded, setLoaded] = useState<number[]>([]);
  const [displayed, setDisplayed] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const animating = !paused && !hovered && !focused && !expanded && visible && inView && !reduced;
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setReduced(preference.matches);
      setVisible(document.visibilityState === "visible");
    };
    update();
    preference.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    const observer =
      "IntersectionObserver" in window
        ? new window.IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
        : null;
    if (root.current && observer) observer.observe(root.current);
    else setInView(true);
    return () => {
      preference.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      observer?.disconnect();
    };
  }, []);
  useEffect(() => {
    const next = (active + 1) % screens.length;
    setVisited((previous) => (previous.includes(active) ? previous : [...previous, active]));
    if (!animating) return;
    setVisited((previous) => (previous.includes(next) ? previous : [...previous, next]));
    const timer = window.setTimeout(() => setActive(next), 6500);
    return () => window.clearTimeout(timer);
  }, [active, animating]);
  useEffect(() => {
    if (loaded.includes(active)) setDisplayed(active);
  }, [active, loaded]);
  function choose(index: number) {
    setPaused(true);
    setActive(index);
  }
  function openPreview() {
    setExpanded(true);
    dialogRef.current?.showModal();
  }
  function closePreview() {
    dialogRef.current?.close();
  }
  const current = screens[active];
  return (
    <div
      className="admin-dashboard-hero"
      ref={root}
      data-animating={animating}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={(event) =>
        setFocused(
          !event.target.closest(".admin-motion-toggle") && event.target.matches(":focus-visible"),
        )
      }
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className="admin-hero-glow" aria-hidden="true" />
      <div className="admin-screen-stack">
        <div className="admin-stack-back admin-stack-back-one" aria-hidden="true" />
        <div className="admin-stack-back admin-stack-back-two" aria-hidden="true" />
        <div className="admin-capture-frame">
          <div className="admin-capture-toolbar">
            <span className="admin-browser-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>Tablo</span>
            <button
              className="admin-motion-toggle"
              type="button"
              disabled={reduced}
              aria-label={
                reduced
                  ? "Animation disabled for reduced motion"
                  : paused
                    ? "Play dashboard animation"
                    : "Pause dashboard animation"
              }
              onClick={() => setPaused((value) => !value)}
            >
              {paused || reduced ? <Play size={13} /> : <Pause size={13} />}
            </button>
          </div>
          <button
            className="admin-capture-launch"
            type="button"
            onClick={openPreview}
            ref={triggerRef}
            aria-label="Enlarge the actual Tablo admin screenshots"
            aria-haspopup="dialog"
          >
            <div className="admin-capture-images">
              {visited.map((index) => (
                <div
                  key={index}
                  className="admin-capture-slide"
                  data-active={displayed === index}
                  aria-hidden={displayed !== index}
                  onLoad={() =>
                    setLoaded((previous) =>
                      previous.includes(index) ? previous : [...previous, index],
                    )
                  }
                >
                  <ScreenImage index={index} priority={index === 0} />
                </div>
              ))}
            </div>
            <span className="admin-capture-enlarge">
              <Expand size={14} />
              View full screen
            </span>
          </button>
        </div>
        <div className="admin-metric-float" aria-hidden="true">
          <div className="admin-metric-label">
            <Receipt size={12} />
            Sales & settlements
          </div>
          <div className="admin-metric-crop">
            <img
              src="/media/admin/overview-sales-v2.webp"
              alt=""
              width={272}
              height={183}
              loading="lazy"
              decoding="async"
            />
          </div>
        </div>
      </div>
      <dialog
        className="admin-preview-dialog"
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        onClose={() => {
          setExpanded(false);
          triggerRef.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const rect = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < rect.left ||
              event.clientX > rect.right ||
              event.clientY < rect.top ||
              event.clientY > rect.bottom
            )
              closePreview();
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            choose((active + 1) % screens.length);
          }
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            choose((active + screens.length - 1) % screens.length);
          }
        }}
      >
        <div className="admin-preview-heading">
          <div>
            <h2 id={`${id}-title`}>{current.name}</h2>
          </div>
          <button type="button" onClick={closePreview} aria-label="Close admin screenshot preview">
            <X size={21} />
          </button>
        </div>
        {expanded && (
          <div className="admin-preview-image">
            <ScreenImage index={active} large priority />
          </div>
        )}
        <div className="admin-preview-footer">
          <button
            type="button"
            onClick={() => choose((active + screens.length - 1) % screens.length)}
            aria-label="Previous admin screenshot"
          >
            <ChevronLeft size={17} />
          </button>
          <p>
            {current.description}
            <span>Captured workspace. This preview does not control a restaurant.</span>
          </p>
          <button
            type="button"
            onClick={() => choose((active + 1) % screens.length)}
            aria-label="Next admin screenshot"
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </dialog>
    </div>
  );
}
