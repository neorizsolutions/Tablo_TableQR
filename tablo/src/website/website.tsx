import { BrandLogo } from "./brand";
import { FestivalProvider, FestivalHeroAccent } from "./festival-effects";
import { WebsiteHeader } from "./website-header";
import { AdminDashboardHero } from "./admin-hero";
import { PlatformBento, HospitalitySection } from "./platform-sections";
import { ProductWalkthroughs, GettingStarted, DeviceCompatibility } from "./website-onboarding";
import { featureImages, solutionImages } from "./restaurant-media-config";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Coffee,
  UtensilsCrossed,
  ChefHat,
  Building2,
} from "lucide-react";
import { publicPricingPlans } from "@/config/public-pricing";
import { API_BASE_URL } from "@/services/apiClient";
import { sendWebsiteEnquiry } from "./website-enquiry";
import { articles, features, solutions } from "./content";
import { ModuleImage } from "./restaurant-media";
import "./website.css";
import "./platform.css";
import "./motion.css";
import { useWebsiteMotion } from "./use-website-motion";
import { useWebsiteTheme } from "./use-website-theme";
import "./refinement.css";
import "../styles/theme-transition.css";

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
const titles: Record<WebsitePageName, string> = {
  home: "Restaurant POS & operations, connected",
  features: "Explore the restaurant operations platform.",
  solutions: "Workflows for your restaurant format.",
  pricing: "Compare Tablo plans.",
  "book-demo": "Book a Tablo demo.",
  contact: "Talk to the Tablo team.",
  about: "More time for the people at your tables.",
  resources: "Practical guides for restaurant teams.",
  "customer-stories": "See where Tablo fits into your day.",
  privacy: "Privacy policy",
  terms: "Website terms",
  cancellation: "Subscriptions, cancellations & refunds",
};
const descriptions: Record<WebsitePageName, string> = {
  home: "Connect restaurant POS, staff ordering, kitchen preparation, billing and inventory with Tablo.",
  features:
    "Explore Tablo QR ordering, restaurant billing, kitchen management, inventory and reports.",
  solutions:
    "Explore Tablo workflows for cafés, restaurants, cloud kitchens and restaurant chains.",
  pricing:
    "Compare Tablo Starter, Standard, Business and Premium plans, setup costs and annual renewals.",
  "book-demo": "Request a Tablo restaurant software demonstration tailored to your business.",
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
function Action({
  children = "Book a demo",
  href = "/book-demo",
  secondary = false,
}: {
  children?: ReactNode;
  href?: string;
  secondary?: boolean;
}) {
  return (
    <a className={`web-button ${secondary ? "web-button-secondary" : ""}`} href={href}>
      {children}
      <ArrowUpRight size={17} aria-hidden="true" />
    </a>
  );
}
function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="web-heading">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}
function FeatureCards() {
  return (
    <div className="web-grid web-grid-three">
      {features.map(({ slug, icon: Icon, name, description }) => (
        <a className="web-card web-feature" key={slug} href={`/features/${slug}`}>
          <ModuleImage
            {...featureImages[slug]}
            sizes="(max-width: 640px) 100vw, (max-width: 900px) 50vw, 33vw"
            className="web-card-photo"
          />
          <div className="web-card-top">
            <span className="web-icon">
              <Icon size={23} />
            </span>
          </div>
          <h3>{name}</h3>
          <p>{description}</p>
          <span className="web-text-link">
            Explore feature <ArrowRight size={16} />
          </span>
        </a>
      ))}
    </div>
  );
}
function SolutionCards() {
  const icons = [Coffee, UtensilsCrossed, ChefHat, Building2];
  return (
    <div className="web-grid web-grid-four">
      {solutions.map((s, i) => {
        const Icon = icons[i];
        return (
          <a className="web-card" href={`/solutions/${s.slug}`} key={s.slug}>
            <ModuleImage
              {...solutionImages[s.slug]}
              sizes="(max-width: 640px) 100vw, (max-width: 1150px) 50vw, 25vw"
              className="web-card-photo"
            />
            <Icon className="web-accent" size={28} />
            <h3>{s.name}</h3>
            <p>{s.description}</p>
            <span className="web-text-link">
              Find your fit <ArrowRight size={16} />
            </span>
          </a>
        );
      })}
    </div>
  );
}
function Pricing({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <div className="web-grid web-grid-four">
        {publicPricingPlans.map((plan) => (
          <article
            key={plan.id}
            className={`web-card web-plan ${plan.highlight ? "web-plan-featured" : ""}`}
          >
            <h3>{plan.name}</h3>
            <p>{plan.description}</p>
            <div className="web-price">
              ₹{plan.firstYearPriceInr.toLocaleString("en-IN")}
              <span> / first year</span>
            </div>
            <p className="web-small">
              Includes ₹{plan.setupFeeInr.toLocaleString("en-IN")} one-time setup.
              <br />₹{plan.annualRenewalPriceInr.toLocaleString("en-IN")} annual renewal.
            </p>
            <Action href={`/book-demo?plan=${plan.id}`}>Discuss {plan.name}</Action>
            <ul className="web-checks">
              {(compact ? plan.features.slice(0, 3) : plan.features).map((f) => (
                <li key={f}>
                  <Check size={16} aria-hidden="true" />
                  {f}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <p className="web-pricing-note">
        Prices in INR. Confirm applicable taxes, outlet scope and any additional services in your
        written quote. Features depend on the selected plan.
      </p>
      {!compact && (
        <div className="web-table-wrap">
          <table>
            <caption>Compare what each plan adds</caption>
            <thead>
              <tr>
                <th scope="col">Capability</th>
                {publicPricingPlans.map((p) => (
                  <th scope="col" key={p.id}>
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                "QR ordering, kitchen queue & basic reports",
                "Waiter orders, dining groups & mixed payments",
                "Ingredient stock, recipe costing & stocktakes",
                "Purchasing, suppliers & multi-outlet transfers",
              ].map((label, i) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {publicPricingPlans.map((p, j) => (
                    <td key={p.id}>{j >= i ? "Included" : "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
const faqs = [
  [
    "Do guests need to download an app?",
    "Guests can scan a table QR code and open the menu in their phone’s browser.",
  ],
  [
    "Can staff take orders too?",
    "Yes. Staff and waiter ordering is included from the Standard plan. We can walk through your service workflow during a demo.",
  ],
  [
    "Can I use English and Malayalam menus?",
    "The public plans include bilingual English and Malayalam menu support.",
  ],
  [
    "How do I choose a plan?",
    "Start with your service workflow. Starter covers QR menus and kitchen queues; higher plans add floor operations, inventory and purchasing. See the pricing comparison or request a demo.",
  ],
  [
    "Is submitting a demo request a booking confirmation?",
    "No. A request is an enquiry. The team will need to confirm availability and arrange a time with you.",
  ],
];
function Faqs() {
  return (
    <div className="web-faqs">
      {faqs.map(([q, a]) => (
        <details key={q}>
          <summary>
            {q}
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}
export function EnquiryForm({ contact = false }: { contact?: boolean }) {
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  const submitting = useRef(false);
  const successFeedback = useRef<HTMLDivElement>(null);
  const errorFeedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (status === "success") successFeedback.current?.focus();
    if (status === "error") errorFeedback.current?.focus();
  }, [status]);
  const localTest =
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    window.location.origin === "http://localhost:5174" &&
    new URLSearchParams(window.location.search).get("localTest") === "1";
  const requestedPlan =
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.search).get("plan") || "";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (!form.reportValidity()) return;
    submitting.current = true;
    setStatus("sending");
    setMessage("");
    try {
      const savedReference = await sendWebsiteEnquiry(
        data,
        contact ? "contact" : "demo",
        localTest ? "http://localhost:5175/api" : API_BASE_URL,
      );
      setReference(savedReference);
      setStatus("success");
      form.reset();
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Couldn’t connect. Please try again.");
    } finally {
      submitting.current = false;
    }
  }
  if (status === "success")
    return (
      <div
        className="web-card web-confirmation enquiry-form"
        role="status"
        tabIndex={-1}
        ref={successFeedback}
      >
        <Check size={40} aria-hidden="true" />
        <h2>{localTest ? "Test saved locally." : "Enquiry received."}</h2>
        {localTest ? (
          <p>Reference <strong>{reference}</strong>. No email or enquiry was sent to Tablo.</p>
        ) : (
          <p>
            Your reference is <strong>{reference}</strong>. Your details have been saved for the team
            to follow up.{!contact && " A demo time has not yet been confirmed."}
          </p>
        )}
        <button className="web-button" onClick={() => setStatus("idle")}>
          Send another enquiry
        </button>
      </div>
    );
  return (
    <form
      className="web-card web-form enquiry-form"
      onSubmit={submit}
      aria-label={contact ? "Contact Tablo" : "Request a Tablo demo"}
      aria-busy={status === "sending"}
    >
      {localTest && (
        <p>Local test only. Use sample details. Data stays on this computer and no email is sent.</p>
      )}
      <div className="web-form-grid">
        <label>
          Your name
          <input name="name" autoComplete="name" required maxLength={120} />
        </label>
        <label>
          Restaurant / business
          <input name="restaurant" autoComplete="organization" required maxLength={160} />
        </label>
        <label>
          Email
          <input type="email" name="email" autoComplete="email" required maxLength={200} />
        </label>
        <label>
          Phone
          <input
            type="tel"
            name="phone"
            autoComplete="tel"
            required
            pattern={"[+0-9\\(\\) .\\-]{7,25}"}
            maxLength={25}
            title="Enter a phone number with 7–25 characters"
          />
        </label>
        <label className="enquiry-field-full">
          City
          <input name="city" autoComplete="address-level2" required maxLength={100} />
        </label>
      </div>
      {contact && (
        <label>
          How can we help?
          <textarea
            name="message"
            rows={4}
            maxLength={2000}
            required
            placeholder="Your service style, number of outlets, or questions…"
          />
        </label>
      )}
      <input
        type="hidden"
        name="plan"
        value={
          !contact && publicPricingPlans.some((p) => p.id === requestedPlan) ? requestedPlan : ""
        }
      />
      <input type="hidden" name="preferredTime" value="" />
      {!contact && <input type="hidden" name="message" value="" />}
      <div className="web-honeypot" aria-hidden="true">
        <label>
          Company website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <label className="web-consent">
        <input name="consent" type="checkbox" value="true" required />
        <span>
          I agree to be contacted about this enquiry and have read the{" "}
          <a href="/privacy">privacy notice</a>.
        </span>
      </label>
      {status === "error" && (
        <p className="web-error" role="alert" tabIndex={-1} ref={errorFeedback}>
          {message}
        </p>
      )}
      <button className="web-button" disabled={status === "sending"} type="submit">
        {status === "sending" ? "Sending…" : contact ? "Send enquiry" : "Request a demo"}
        <ArrowUpRight size={17} />
      </button>
    </form>
  );
}
export function EnquirySection({ contact = false }: { contact?: boolean }) {
  return (
    <div className="website-enquiry-layout">
      <div className="website-enquiry-copy">
        <h2>Let's talk about your restaurant.</h2>
        <p>Share your details and the team will get back to you.</p>
      </div>
      <EnquiryForm contact={contact} />
    </div>
  );
}
export function WebsitePage({ page, slug }: { page: WebsitePageName; slug?: string }) {
  const motionRoot = useWebsiteMotion(page, slug);
  const { theme, changeTheme } = useWebsiteTheme();
  useEffect(() => {
    document.documentElement.classList.add("tablo-public-website");
    return () => document.documentElement.classList.remove("tablo-public-website");
  }, []);
  const feature = features.find((f) => f.slug === slug);
  const solution = solutions.find((s) => s.slug === slug);
  const article = articles.find((a) => a.slug === slug);
  const missing =
    !!slug &&
    !(page === "features"
      ? feature
      : page === "solutions"
        ? solution
        : page === "resources"
          ? article
          : false);
  const title = missing
    ? "Page not found"
    : slug
      ? feature?.title || solution?.name || article?.title || titles[page]
      : titles[page];
  useEffect(() => {
    const previous = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const oldDescription = meta?.getAttribute("content");
    document.title = `${title} | Tablo`;
    meta?.setAttribute("content", descriptions[page]);
    return () => {
      document.title = previous;
      if (oldDescription) meta?.setAttribute("content", oldDescription);
    };
  }, [title, page]);
  const nav = [
    ["/features", "Features"],
    ["/solutions", "Solutions"],
    ["/pricing", "Pricing"],
    ["/resources", "Resources"],
    ["/contact", "Contact"],
  ];
  return (
    <FestivalProvider>
      <div className="website" data-theme={theme} ref={motionRoot}>
        <a className="web-skip" href="#website-main">
          Skip to content
        </a>
        <WebsiteHeader theme={theme} onThemeChange={changeTheme} page={page} />
        <main id="website-main">
          {page === "home" ? (
            <>
              <section className="platform-hero-wrap">
                <FestivalHeroAccent />
                <div className="web-hero platform-hero web-container">
                  <div className="web-hero-copy">
                    <h1>
                      Your entire
                      <br />
                      restaurant.
                      <br />
                      <span>
                        One connected
                        <br className="hero-wide-break" /> platform.
                      </span>
                    </h1>
                    <p>
                      From the counter to the kitchen, bring orders, tables, billing and inventory
                      together. Give every part of your team a clearer way to work.
                    </p>
                    <div className="web-actions">
                      <Action href="#request-demo" />
                      <Action href="#product-tour" secondary>
                        Explore the platform
                      </Action>
                    </div>
                  </div>
                  <AdminDashboardHero />
                </div>
              </section>
              <ProductWalkthroughs />
              <PlatformBento />
              <HospitalitySection />
              <GettingStarted />
              <DeviceCompatibility />
              <section className="web-section web-tinted">
                <div className="web-container">
                  <Heading title="Plans and pricing.">
                    Compare features, setup costs and annual renewals.
                  </Heading>
                  <Pricing compact />
                  <a className="web-text-link web-centered-link" href="/pricing">
                    Compare every plan <ArrowRight size={17} />
                  </a>
                </div>
              </section>
              <section
                className="web-section web-container homepage-demo-section"
                id="request-demo"
                aria-label="Request a demo"
              >
                <EnquirySection />
              </section>
              <section className="web-section web-container web-faq-section">
                <Heading title="Frequently asked questions." />
                <Faqs />
              </section>
            </>
          ) : (
            <>
              <section className="web-page-hero web-container">
                <a href="/" className="web-breadcrumb">
                  Home / {page.replaceAll("-", " ")}
                  {slug ? ` / ${slug.replaceAll("-", " ")}` : ""}
                </a>
                {missing && <p>404</p>}
                <h1>{title}</h1>
                <p>
                  {missing
                    ? "This page does not exist. Explore our features or return home."
                    : slug
                      ? feature?.description || solution?.description || article?.intro
                      : descriptions[page]}
                </p>
              </section>
              <section className="web-container web-page-content">
                {missing ? (
                  <Action href="/">Back to home</Action>
                ) : page === "features" ? (
                  feature ? (
                    <div className="web-detail-grid">
                      <div>
                        <Heading title="What you can do" />
                        <ul className="web-checks web-large-checks">
                          {feature.benefits.map((b) => (
                            <li key={b}>
                              <Check size={20} />
                              {b}
                            </li>
                          ))}
                        </ul>
                        <Action />
                      </div>
                      <aside className="web-card">
                        <ModuleImage
                          {...featureImages[feature.slug]}
                          className="web-detail-photo"
                        />
                        <ol className="web-steps">
                          {feature.steps.map((step, i) => (
                            <li key={step}>
                              <span>0{i + 1}</span>
                              <h3>{step}</h3>
                            </li>
                          ))}
                        </ol>
                        <p>Availability depends on your selected plan.</p>
                        <a href="/pricing" className="web-text-link">
                          Compare plans <ArrowRight size={16} />
                        </a>
                      </aside>
                    </div>
                  ) : (
                    <FeatureCards />
                  )
                ) : null}
                {!missing &&
                  page === "solutions" &&
                  (solution ? (
                    <div className="web-detail-grid">
                      <div>
                        <Heading title="What your team needs" />
                        <ul className="web-checks web-large-checks">
                          {solution.needs.map((n) => (
                            <li key={n}>
                              <Check size={20} />
                              {n}
                            </li>
                          ))}
                        </ul>
                        <Action />
                      </div>
                      <aside className="web-card">
                        <ModuleImage
                          {...solutionImages[solution.slug]}
                          className="web-detail-photo"
                        />
                        <h2>{solution.plan}</h2>
                        <p>
                          Explore {solution.plan} as a starting point. Your team’s requirements will
                          determine the right fit.
                        </p>
                        <Action href="/pricing" secondary>
                          View plans
                        </Action>
                      </aside>
                    </div>
                  ) : (
                    <SolutionCards />
                  ))}
                {page === "pricing" && (
                  <>
                    <Pricing />
                    <div className="web-section web-faq-section">
                      <Heading title="Pricing questions" />
                      <Faqs />
                    </div>
                  </>
                )}
                {(page === "book-demo" || page === "contact") && (
                  <EnquirySection contact={page === "contact"} />
                )}
                {page === "about" && (
                  <div className="web-detail-grid">
                    <div className="web-prose">
                      <h2>Built around hospitality.</h2>
                      <p>
                        Restaurants bring people together. Tablo connects the everyday work that
                        makes that possible: guest orders, kitchen preparation, table service,
                        payments and stock.
                      </p>
                      <p>
                        Our focus is practical: clear workflows for your team, a straightforward
                        experience for your guests, and useful information for the people running
                        the restaurant.
                      </p>
                      <h2>Start with your restaurant.</h2>
                      <p>
                        Explore the features and plans, then request a conversation about your
                        service style and requirements.
                      </p>
                      <Action />
                    </div>
                    <ModuleImage
                      name="overview"
                      alt="Tablo restaurant operations dashboard with sales, shifts and payment summaries"
                      className="web-about-photo"
                    />
                  </div>
                )}
                {!missing &&
                  page === "resources" &&
                  (article ? (
                    <article className="web-prose web-article">
                      {article.sections.map(([heading, text]) => (
                        <section key={heading}>
                          <h2>{heading}</h2>
                          <p>{text}</p>
                        </section>
                      ))}
                      <Action href="/resources" secondary>
                        All resources
                      </Action>
                    </article>
                  ) : (
                    <div className="web-grid web-grid-three">
                      {articles.map((a) => (
                        <a className="web-card" href={`/resources/${a.slug}`} key={a.slug}>
                          <p className="web-resource-category">{a.category}</p>
                          <h2>{a.title}</h2>
                          <p>{a.intro}</p>
                          <span className="web-text-link">
                            Read the guide <ArrowRight size={16} />
                          </span>
                        </a>
                      ))}
                    </div>
                  ))}
                {page === "customer-stories" && (
                  <>
                    <p className="web-notice">
                      These are illustrative workflows, not customer testimonials or measured
                      results. Verified customer stories will be added when available.
                    </p>
                    <SolutionCards />
                  </>
                )}
                {page === "privacy" && (
                  <div className="web-prose web-article">
                    <h2>Demo and contact forms</h2>
                    <p>
                      Both forms collect your name, restaurant or business name, email address,
                      phone number and city. The contact form also requires a message. If you open
                      the demo page from a plan-specific pricing link, that plan is included with
                      your request. The current forms do not ask for a preferred appointment time.
                    </p>
                    <p>
                      Submitted details are sent to the Tablo service and stored with the enquiry
                      type, your contact consent, a reference number and the submission date and
                      time. Authorised administrators can review these records to respond to your
                      enquiry and discuss a demo, setup or plans. The consent checkbox allows
                      contact about your request; it does not create a newsletter subscription.
                    </p>
                    <p>
                      Tablo does not save form drafts in browser storage. A receipt reference is
                      displayed after the service confirms the save. Requesting a demo does not
                      confirm an appointment, create a restaurant account or purchase a
                      subscription.
                    </p>
                    <p>
                      Enquiry details are also used for internal email notifications through Brevo,
                      our transactional email provider, so the team can follow up. Authorised
                      platform administrators and support staff can review enquiries in Tablo. Email
                      copies may remain in the team mailbox and the provider’s records; these copies
                      are considered when handling a privacy request. A saved enquiry remains
                      available to the team even if its email notification fails.
                    </p>
                    <h2>Your theme preference</h2>
                    <p>
                      When you change the website theme, Tablo saves Default, Light or Dark in your
                      browser’s local storage under the key <code>tablo-website-theme</code>. This
                      is a display preference, not a cookie or a visitor identifier, and is not
                      included in demo or contact submissions.
                    </p>
                    <p>
                      The preference applies to this website in the same browser. It has no
                      automatic expiry and remains until you change it or clear this website’s
                      browser data. If local storage is unavailable, the website still works, but
                      your theme choice may not be remembered.
                    </p>
                    <h2>Tracking and external resources</h2>
                    <p>
                      The public marketing pages do not currently include analytics or advertising
                      tracking scripts. The shared page HTML loads a stylesheet from Google Fonts
                      and may request its font files. Those requests send normal connection details,
                      including your IP address and browser information, to Google.
                    </p>
                    <p>
                      The enquiry service uses connection IP addresses to limit repeated requests.
                      Spam checks help protect the forms from automated submissions.
                    </p>
                    <h2>Stored enquiries and privacy requests</h2>
                    <p>
                      The current enquiry service does not automatically expire or delete enquiry
                      records. Use the <a href="/contact">contact form</a> to ask about your stored
                      enquiry or request correction or deletion. Include your enquiry reference if
                      available. Do not submit passwords, payment-card details or sensitive guest
                      information through these forms.
                    </p>
                    <h2>Scope</h2>
                    <p>
                      This policy describes the public website, its theme preference and its demo
                      and contact forms. Restaurant accounts, staff access and operational records
                      in the signed-in application are covered separately by the applicable service
                      agreement.
                    </p>
                    <Action href="/contact" secondary>
                      Contact the team
                    </Action>
                  </div>
                )}
                {page === "terms" && (
                  <div className="web-prose web-article">
                    <h2>Using this website</h2>
                    <p>
                      This website provides information about Tablo. Feature availability depends on
                      the plan and deployment. A demo enquiry does not create an account, confirm an
                      appointment or purchase a subscription.
                    </p>
                    <h2>Pricing and purchases</h2>
                    <p>
                      Published plan amounts are in INR. Confirm taxes, setup, outlet coverage,
                      additional services and the applicable service agreement in a written quote
                      before purchasing.
                    </p>
                    <h2>Enquiries</h2>
                    <p>
                      Submit accurate contact details and only information you are authorised to
                      share. Do not use the forms to submit sensitive restaurant or customer
                      records.
                    </p>
                    <h2>Service agreement</h2>
                    <p>
                      Subscription rights, support commitments and account obligations must be set
                      out in the agreement provided at purchase. Contact the team for these terms.
                    </p>
                    <Action href="/contact" secondary>
                      Ask a question
                    </Action>
                  </div>
                )}
                {page === "cancellation" && (
                  <div className="web-prose web-article">
                    <h2>Before purchasing</h2>
                    <p>
                      Ask for written confirmation of your subscription period, renewal process,
                      setup charges, cancellation method and refund eligibility. The website does
                      not process payments or cancellations.
                    </p>
                    <h2>Existing subscriptions</h2>
                    <p>
                      Use Support in your signed-in workspace to ask about cancellation or a billing
                      issue. Provide the relevant account and invoice reference through the support
                      channel.
                    </p>
                    <h2>Refund eligibility</h2>
                    <p>
                      Refund eligibility and any treatment of setup fees depend on your applicable
                      purchase agreement and legal rights. This page does not promise a refund or an
                      automatic renewal arrangement.
                    </p>
                    <Action href="/contact" secondary>
                      Ask about terms
                    </Action>
                  </div>
                )}
              </section>
            </>
          )}
          {!missing &&
            !["home", "book-demo", "contact", "privacy", "terms", "cancellation"].includes(
              page,
            ) && (
              <section className="web-container web-cta">
                <div>
                  <h2>See how Tablo fits your restaurant.</h2>
                </div>
                <Action>Book your walkthrough</Action>
              </section>
            )}
        </main>
        <footer className="web-footer">
          <div className="web-container">
            <div className="web-footer-grid">
              <div>
                <a href="/" className="web-brand" aria-label="Tablo home">
                  <BrandLogo />
                </a>
                <p>
                  Good food. Great service.
                  <br />
                  All connected.
                </p>
              </div>
              <div>
                <h2>Explore</h2>
                {nav.slice(0, 4).map(([href, name]) => (
                  <a href={href} key={href}>
                    {name}
                  </a>
                ))}
              </div>
              <div>
                <h2>Meet Tablo</h2>
                <a href="/about">About us</a>
                <a href="/customer-stories">Service examples</a>
                <a href="/contact">Contact</a>
                <a href="/book-demo">Book a demo</a>
              </div>
              <div>
                <h2>The details</h2>
                <a href="/privacy">Privacy notice</a>
                <a href="/terms">Website terms</a>
                <a href="/cancellation">Cancellation & refunds</a>
                <Link to="/auth">Staff sign in</Link>
              </div>
            </div>
            <div className="web-footer-bottom">
              <span>© {new Date().getFullYear()} Tablo</span>
              <span>Made for the people behind every plate.</span>
            </div>
          </div>
        </footer>
      </div>
    </FestivalProvider>
  );
}
