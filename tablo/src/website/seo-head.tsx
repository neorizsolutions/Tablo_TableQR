import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { PUBLIC_SITE_ORIGIN, websiteSeo, websiteStructuredData } from "./seo";

export function WebsiteSeoHead() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    const page = websiteSeo(pathname);
    const setMeta = (key: string, content: string, property = false) => {
      const attribute = property ? "property" : "name";
      let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, key);
        document.head.append(element);
      }
      element.content = content;
    };
    setMeta("robots", page ? "index, follow" : "noindex, follow");
    document.head.querySelectorAll("[data-website-seo]").forEach((element) => element.remove());
    if (!page) return;
    const origin = PUBLIC_SITE_ORIGIN;
    const url = origin + page.path;
    const canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = url;
    canonical.dataset.websiteSeo = "true";
    document.head.append(canonical);
    document.title = page.title;
    setMeta("description", page.description);
    for (const [key, value] of Object.entries({
      "og:type": "website",
      "og:site_name": "Tablo",
      "og:title": page.title,
      "og:description": page.description,
      "og:url": url,
      "og:image": `${origin}/brand/apple-touch-icon-v4.png`,
    }))
      setMeta(key, value, true);
    setMeta("twitter:card", "summary");
    setMeta("twitter:title", page.title);
    setMeta("twitter:description", page.description);
    const structured = document.createElement("script");
    structured.type = "application/ld+json";
    structured.dataset.websiteSeo = "true";
    structured.textContent = JSON.stringify(websiteStructuredData(origin));
    document.head.append(structured);
  }, [pathname]);
  return null;
}
