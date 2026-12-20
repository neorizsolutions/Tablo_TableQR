import { articles, features, solutions } from "./content";
export type WebsitePageName =
  | "home"
  | "features"
  | "solutions"
  | "pricing"
  | "book-demo"
  | "contact"
  | "about"
  | "resources"
  | "customer-stories"
  | "privacy"
  | "terms"
  | "cancellation";
export const titles: Record<WebsitePageName, string> = {
  home: "Restaurant POS & operations, connected",
  features: "Explore the restaurant operations platform.",
  solutions: "Workflows for your restaurant format.",
  pricing: "Compare Tablo plans.",
  "book-demo": "Request your one-month free Premium trial.",
  contact: "Talk to the Tablo team.",
  about: "More time for the people at your tables.",
  resources: "Practical guides for restaurant teams.",
  "customer-stories": "See where Tablo fits into your day.",
  privacy: "Privacy policy",
  terms: "Website terms",
  cancellation: "Subscriptions, cancellations & refunds",
};
export const descriptions: Record<WebsitePageName, string> = {
  home: "Connect restaurant POS, ordering, kitchen, billing and inventory. Request a one-month free Premium trial with team-assisted setup.",
  features:
    "Explore Tablo QR ordering, restaurant billing, kitchen management, inventory and reports.",
  solutions:
    "Explore Tablo workflows for cafés, restaurants, cloud kitchens and restaurant chains.",
  pricing:
    "Compare Basic, Plus and Premium yearly software plans, included features and separate setup services. Try Premium free for one month.",
  "book-demo":
    "Request a one-month free Premium trial with team-assisted setup. No payment details required and no automatic charges.",
  contact: "Contact Tablo about restaurant software, plans and getting started.",
  about: "Discover Tablo’s approach to connected restaurant service.",
  resources: "Practical guides for QR menus, restaurant service and recipe costing.",
  "customer-stories":
    "Illustrative restaurant workflows showing how Tablo can support daily service.",
  privacy: "Learn how this website handles enquiry information and theme preferences.",
  terms: "Information about using the Tablo public website.",
  cancellation:
    "How to request subscription cancellation and clarify refund terms before purchasing.",
};

export const PUBLIC_SITE_ORIGIN = "https://tablopos.neorizsolutions.com";
export const websiteSeoPages = [
  ...Object.keys(titles).map((page) => ({
    path: page === "home" ? "/" : `/${page}`,
    title: `${titles[page as WebsitePageName]} | Tablo`,
    description: descriptions[page as WebsitePageName],
  })),
  ...features.map((f) => ({
    path: `/features/${f.slug}`,
    title: `${f.name} software for restaurants | Tablo`,
    description: f.description,
  })),
  ...solutions.map((s) => ({
    path: `/solutions/${s.slug}`,
    title: `Restaurant software for ${s.name.toLowerCase()} | Tablo`,
    description: s.description,
  })),
  ...articles.map((a) => ({
    path: `/resources/${a.slug}`,
    title: `${a.title} | Tablo`,
    description: a.intro,
  })),
];
export function websiteSeo(path: string) {
  return websiteSeoPages.find((page) => page.path === (path.replace(/\/$/, "") || "/"));
}
export function websiteStructuredData(origin = PUBLIC_SITE_ORIGIN) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: "Tablo",
        url: origin,
        logo: `${origin}/brand/apple-touch-icon-v4.png`,
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: "Tablo",
        url: origin,
        publisher: { "@id": `${origin}/#organization` },
      },
      {
        "@type": "SoftwareApplication",
        name: "Tablo",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web browser",
        url: origin,
        description: descriptions.home,
      },
    ],
  };
}
