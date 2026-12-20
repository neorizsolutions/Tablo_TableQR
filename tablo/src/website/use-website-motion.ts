import { useEffect, useRef } from "react";

const revealTargets = [
  ".web-heading",
  ".product-tour-tabs",
  ".product-tour-panel",
  ".workflow-tabs",
  ".workflow-panel",
  ".bento-module",
  ".platform-extra-links > a",
  ".hospitality-visual",
  ".hospitality-grid > div:last-child",
  ".service-assurance > div",
  ".web-grid > .web-card",
  ".web-explainer-player",
  ".web-faqs > details",
  ".web-cta",
  ".web-page-hero",
  ".web-prose > section",
  ".web-detail-grid > *",
  ".web-footer-grid > div",
].join(", ");

export function useWebsiteMotion(page: string, slug?: string) {
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const targets = [...root.querySelectorAll<HTMLElement>(revealTargets)];
    let observer: IntersectionObserver | undefined;
    let frame = 0;
    let pointerFrame = 0;
    let activeCard: HTMLElement | null = null;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const hero = root.querySelector<HTMLElement>(".platform-hero-wrap");

    function clearCard() {
      activeCard?.style.removeProperty("--hover-tilt-x");
      activeCard?.style.removeProperty("--hover-tilt-y");
      activeCard = null;
    }

    function followPointer(event: PointerEvent) {
      if (preference.matches || !finePointer.matches || event.pointerType === "touch") return;
      const card = (event.target as Element).closest<HTMLElement>(
        ".bento-module, .web-feature, .web-plan",
      );
      if (card !== activeCard) {
        clearCard();
        activeCard = card;
      }
      window.cancelAnimationFrame(pointerFrame);
      if (!card) return;
      const x = event.clientX;
      const y = event.clientY;
      pointerFrame = window.requestAnimationFrame(() => {
        const box = card.getBoundingClientRect();
        const localX = x - box.left;
        const localY = y - box.top;
        card.style.setProperty("--spotlight-x", `${localX}px`);
        card.style.setProperty("--spotlight-y", `${localY}px`);
        card.style.setProperty(
          "--hover-tilt-x",
          `${Math.max(-1.2, Math.min(1.2, (0.5 - localY / box.height) * 2.4))}deg`,
        );
        card.style.setProperty(
          "--hover-tilt-y",
          `${Math.max(-1.2, Math.min(1.2, (localX / box.width - 0.5) * 2.4))}deg`,
        );
      });
    }

    function enableReveals() {
      observer?.disconnect();
      targets.forEach((target) => {
        target.classList.add("web-reveal");
        target.dataset.revealStyle = target.matches(".hospitality-visual, .web-explainer-player")
          ? "image"
          : target.matches(".product-tour-panel, .workflow-panel")
            ? "panel"
            : target.matches(".bento-module, .web-card")
              ? "card"
              : "up";
        target.dataset.revealed = "true";
      });
      if (preference.matches || !("IntersectionObserver" in window)) return;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            (entry.target as HTMLElement).dataset.revealed = "true";
            observer?.unobserve(entry.target);
          }
        },
        { threshold: 0.08, rootMargin: "0px 0px -24px 0px" },
      );
      targets.forEach((target) => {
        // Above-the-fold content is always visible, including deep-linked sections.
        if (target.getBoundingClientRect().top < window.innerHeight - 24) return;
        target.dataset.revealed = "false";
        const siblings = [...(target.parentElement?.children ?? [])];
        target.style.setProperty(
          "--reveal-delay",
          `${Math.min(siblings.indexOf(target) % 4, 3) * 65}ms`,
        );
        observer?.observe(target);
      });
    }

    function updateScroll() {
      frame = 0;
      root!.dataset.scrolled = window.scrollY > 24 ? "true" : "false";
      root!.style.setProperty(
        "--hero-depth",
        preference.matches ? "0px" : `${Math.min(window.scrollY * 0.035, 18)}px`,
      );
      root!.dataset.heroInView = hero && hero.getBoundingClientRect().bottom > 0 ? "true" : "false";
    }
    function queueScrollUpdate() {
      if (!frame) frame = window.requestAnimationFrame(updateScroll);
    }
    function revealFocused(event: FocusEvent) {
      const focused = event.target as HTMLElement;
      // Keyboard navigation must never land on an invisible reveal target.
      targets
        .filter((target) => target.contains(focused))
        .forEach((target) => {
          target.dataset.revealed = "true";
          observer?.unobserve(target);
        });
    }

    enableReveals();
    updateScroll();
    window.addEventListener("scroll", queueScrollUpdate, { passive: true });
    window.addEventListener("resize", queueScrollUpdate);
    preference.addEventListener("change", enableReveals);
    root.addEventListener("focusin", revealFocused);
    root.addEventListener("pointermove", followPointer, { passive: true });
    root.addEventListener("pointerleave", clearCard);
    const resizeObserver =
      "ResizeObserver" in window ? new ResizeObserver(queueScrollUpdate) : undefined;
    resizeObserver?.observe(root);
    return () => {
      observer?.disconnect();
      resizeObserver?.disconnect();
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(pointerFrame);
      clearCard();
      window.removeEventListener("scroll", queueScrollUpdate);
      window.removeEventListener("resize", queueScrollUpdate);
      preference.removeEventListener("change", enableReveals);
      root.removeEventListener("focusin", revealFocused);
      root.removeEventListener("pointermove", followPointer);
      root.removeEventListener("pointerleave", clearCard);
      targets.forEach((target) => {
        target.classList.remove("web-reveal");
        delete target.dataset.revealed;
        delete target.dataset.revealStyle;
      });
    };
  }, [page, slug]);
  return rootRef;
}
