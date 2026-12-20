import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Minus, Sparkles, Receipt, Settings2, PlugZap } from "lucide-react";
import {
  normaliseWebsitePlans,
  pricingFeatureGroups,
  publicPricingPlans,
  type PublicPricingPlan,
} from "@/config/public-pricing";
import { API_BASE_URL } from "@/services/apiClient";
import "./website-pricing.css";

const money = (value: number) => `₹${value.toLocaleString("en-IN")}`;

export function WebsitePricing({ compact = false }: { compact?: boolean }) {
  const [plans, setPlans] = useState<PublicPricingPlan[]>(publicPricingPlans);
  const [reference, setReference] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${API_BASE_URL}/website/plans`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Plans unavailable");
        return response.json();
      })
      .then((value) => {
        if (!controller.signal.aborted) {
          setPlans(normaliseWebsitePlans(value));
          setReference(false);
        }
      })
      .catch(() => {
        /* Reference prices remain clearly labelled; never infer extra entitlements. */
      });
    return () => controller.abort();
  }, []);
  return (
    <div className={`tablo-pricing ${compact ? "tablo-pricing-compact" : ""}`}>
      {!compact && (
        <div className="pricing-intro">
          <span className="pricing-eyebrow">ONE PLATFORM. THREE PLANS.</span>
          <h1>Pick what your restaurant needs.</h1>
          <p>
            Start with the essentials. Add floor operations. Bring stock and purchasing into the
            picture when you need them.
          </p>
        </div>
      )}
      <div className="pricing-trial-strip">
        <span className="pricing-trial-icon">
          <Sparkles size={22} />
        </span>
        <div>
          <strong>Premium, free for your first month.</strong>
          <p>
            One calendar month from workspace creation. No payment details or automatic charges.
          </p>
        </div>
        <a href="/book-demo?plan=premium">
          Request free trial <ArrowUpRight size={17} />
        </a>
      </div>
      <div className="pricing-toolbar">
        <p>
          {reference
            ? "Reference yearly prices · confirm your final quote"
            : "Yearly software subscriptions"}
        </p>
        <span className="pricing-period">Billed yearly - per outlet</span>
      </div>
      {!plans.length && (
        <p role="status" className="pricing-empty">
          Plans are being updated. <a href="/contact">Contact Tablo for a quote.</a>
        </p>
      )}
      <div className="pricing-plan-grid">
        {plans.map((plan) => (
          <article
            className={`pricing-plan ${plan.highlight ? "pricing-plan-recommended" : ""}`}
            key={plan.id}
          >
            <div className="pricing-plan-top">
              <span>{plan.badge}</span>
              {plan.highlight && <span className="pricing-popular">Most popular</span>}
            </div>
            <h3>{plan.name}</h3>
            <p className="pricing-description">{plan.description}</p>
            <p className="pricing-amount">
              {money(plan.annualPriceInr)}
              <span> / year per outlet</span>
            </p>
            <p className="pricing-price-note">Paid annually · applicable taxes extra</p>
            <a
              className={`web-button ${plan.highlight ? "" : "web-button-secondary"}`}
              href={`/book-demo?plan=${plan.id}`}
            >
              Discuss {plan.name}
              <ArrowUpRight size={17} />
            </a>
            <div className="pricing-limits">
              <span>
                <strong>{plan.maxOutlets}</strong> {plan.maxOutlets === 1 ? "outlet" : "outlets"}
              </span>
              <span>
                <strong>{plan.maxTables}</strong> tables
              </span>
            </div>
            <ul>
              {planHighlights(plan).map((feature) => (
                <li key={feature}>
                  <Check size={17} aria-hidden="true" />
                  {feature}
                </li>
              ))}
            </ul>
            <a
              className="pricing-details-link"
              href={compact ? "/pricing#plan-comparison" : "#plan-comparison"}
            >
              See exact feature availability <span aria-hidden="true">↓</span>
            </a>
          </article>
        ))}
      </div>
      <p className="pricing-footnote">
        Prices are for the software plan. Hardware, payment-provider charges and any agreed setup
        work are separate. Existing customers keep their agreed subscription terms.
      </p>
      {!compact && (
        <>
          <section
            id="plan-comparison"
            className="pricing-comparison"
            aria-labelledby="plan-comparison-title"
          >
            <span className="pricing-eyebrow">WHAT YOU GET</span>
            <h2 id="plan-comparison-title">The details, side by side.</h2>
            <p>
              Plan features are shown individually. Included tools are not automatically
              extra-charge add-ons.
            </p>
            <div
              className="pricing-table-scroll"
              role="region"
              aria-label="Plan feature comparison"
              tabIndex={0}
            >
              <table>
                <caption className="sr-only">Tablo software plan features and limits</caption>
                <thead>
                  <tr>
                    <th scope="col">Features</th>
                    {plans.map((plan) => (
                      <th scope="col" key={plan.id}>
                        {plan.name}
                        <small>{money(plan.annualPriceInr)}/year</small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pricingFeatureGroups.map((group) => (
                    <FeatureGroup key={group.title} group={group} plans={plans} />
                  ))}
                  <tr className="pricing-table-group">
                    <th colSpan={plans.length + 1}>Workspace limits</th>
                  </tr>
                  {(
                    [
                      ["Outlets", "maxOutlets"],
                      ["Tables", "maxTables"],
                      ["Kitchen stations", "maxKitchenStations"],
                    ] as const
                  ).map(([label, key]) => (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      {plans.map((plan) => (
                        <td key={plan.id}>{plan[key]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section
            id="service-scope"
            className="pricing-service-scope"
            aria-labelledby="pricing-service-title"
          >
            <span className="pricing-eyebrow">SOFTWARE, SERVICES & CONNECTIONS</span>
            <h2 id="pricing-service-title">Know what you are choosing.</h2>
            <div className="pricing-scope-grid">
              <article>
                <Receipt size={25} />
                <span className="pricing-scope-tag">Included by plan</span>
                <h3>Your software tools</h3>
                <p>
                  QR ordering, kitchen display, staff orders, inventory and purchasing are software
                  capabilities. Use the table above to see which plan includes each one.
                </p>
                <a href="#plan-comparison">
                  Compare plan features <ArrowUpRight size={15} />
                </a>
              </article>
              <article id="setup-services">
                <Settings2 size={25} />
                <span className="pricing-scope-tag">Quoted separately</span>
                <h3>Setup & equipment</h3>
                <p>
                  Confirm menu import, data migration, onsite training and rollout assistance in
                  your written quote. Printer hardware, devices and payment-provider fees are not
                  included in the software price.
                </p>
                <a href="/contact">
                  Discuss your setup <ArrowUpRight size={15} />
                </a>
              </article>
              <article id="integrations">
                <PlugZap size={25} />
                <span className="pricing-scope-tag">Confirm before purchase</span>
                <h3>External connections</h3>
                <p>
                  Swiggy/Zomato automatic sync, loyalty marketing, Google review sync and offline
                  billing are not currently offered as ready-to-use Tablo features.
                </p>
                <a href="/contact">
                  Ask about a requirement <ArrowUpRight size={15} />
                </a>
              </article>
            </div>
            <p className="pricing-feedback-note" id="guest-feedback">
              <strong>Guest feedback is different from CRM automation.</strong> Tablo can collect
              feedback from eligible QR dine-in visits. It does not currently provide a complete
              loyalty or marketing automation service.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function FeatureGroup({
  group,
  plans,
}: {
  group: (typeof pricingFeatureGroups)[number];
  plans: PublicPricingPlan[];
}) {
  return (
    <>
      <tr className="pricing-table-group">
        <th colSpan={plans.length + 1}>{group.title}</th>
      </tr>
      {group.rows.map(([label, capability]) => (
        <tr key={capability}>
          <th scope="row">{label}</th>
          {plans.map((plan) => (
            <td key={plan.id}>
              {plan.capabilities.includes(capability) ? (
                <span className="pricing-included">
                  <Check size={17} aria-hidden="true" />
                  <span className="sr-only">Included</span>
                </span>
              ) : (
                <span className="pricing-excluded">
                  <Minus size={17} aria-hidden="true" />
                  <span className="sr-only">Not included</span>
                </span>
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function planHighlights(plan: PublicPricingPlan): string[] {
  const group = pricingFeatureGroups[plan.id === "premium" ? 2 : plan.id === "plus" ? 1 : 0];
  return [...group.rows, ...pricingFeatureGroups.flatMap((item) => item.rows)]
    .filter(
      (row, index, rows) =>
        plan.capabilities.includes(row[1]) &&
        rows.findIndex((other) => other[1] === row[1]) === index,
    )
    .slice(0, 5)
    .map((row) => row[0]);
}
