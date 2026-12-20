import { useId, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChefHat,
  Package,
  Receipt,
  Users,
  QrCode,
  BarChart3,
} from "lucide-react";
import { ProductPreview } from "./product-preview";
import { productTabs, workflowSteps } from "./product-tour-data";
import { ModuleImage } from "./restaurant-media";
function changeTabWithKeys(
  event: KeyboardEvent<HTMLButtonElement>,
  index: number,
  length: number,
  select: (index: number) => void,
) {
  let next = index;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % length;
  else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
    next = (index + length - 1) % length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = length - 1;
  else return;
  event.preventDefault();
  select(next);
  const buttons =
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  buttons?.[next]?.focus();
}
export function ProductTour() {
  const [selected, setSelected] = useState(0);
  const id = useId();
  const tab = productTabs[selected];
  return (
    <section
      className="web-section web-container product-tour-section"
      id="product-tour"
      aria-labelledby={`${id}-title`}
    >
      <div className="web-section-top">
        <div className="web-heading">
          <h2 id={`${id}-title`}>Explore Tablo.</h2>
          <p>Try billing, kitchen orders, tables, stock and reports below.</p>
        </div>
      </div>
      <div
        className="product-tour-tabs"
        role="tablist"
        aria-label="Explore Tablo product workflows"
      >
        {productTabs.map(({ id: tabId, name, icon: Icon }, index) => (
          <button
            role="tab"
            id={`${id}-tab-${tabId}`}
            aria-controls={`${id}-panel`}
            aria-selected={selected === index}
            tabIndex={selected === index ? 0 : -1}
            onKeyDown={(event) => changeTabWithKeys(event, index, productTabs.length, setSelected)}
            onClick={() => setSelected(index)}
            key={tabId}
          >
            <Icon size={18} />
            {name}
          </button>
        ))}
      </div>
      <div
        className="product-tour-panel"
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${tab.id}`}
        tabIndex={0}
      >
        <div className="product-tour-copy" key={`${tab.id}-copy`}>
          <h3>{tab.title}</h3>
          <p>{tab.description}</p>
          <ul>
            {tab.benefits.map((benefit) => (
              <li key={benefit}>
                <Check size={16} />
                {benefit}
              </li>
            ))}
          </ul>
          <a href={tab.href} className="web-text-link">
            Explore {tab.name.toLowerCase()}
            <ArrowUpRight size={16} />
          </a>
          <p className="tour-interaction-hint">{tab.action}</p>
        </div>
        <div className="restaurant-console console-tour">
          <div className="console-window-bar">
            <span className="console-window-dots">
              <i />
              <i />
              <i />
            </span>
            <strong>Tablo / {tab.name}</strong>
            <span>Sample workspace</span>
          </div>
          <div className="console-tour-body" key={tab.id}>
            <ProductPreview mode={tab.id} />
          </div>
          <div className="console-demo-note">
            Illustrative preview. Sample data only. Features vary by plan.
          </div>
        </div>
      </div>
    </section>
  );
}
export function WorkflowExperience() {
  const [selected, setSelected] = useState(0);
  const id = useId();
  const step = workflowSteps[selected];
  return (
    <section className="web-section workflow-section">
      <div className="web-container">
        <div className="web-heading">
          <h2>From order to payment.</h2>
          <p>
            Follow a sample order through the restaurant. Select a step to see what happens next.
          </p>
        </div>
        <div className="workflow-tabs" role="tablist" aria-label="Restaurant service stages">
          {workflowSteps.map((item, i) => (
            <button
              key={item.id}
              role="tab"
              id={`${id}-tab-${item.id}`}
              aria-controls={`${id}-panel`}
              aria-selected={i === selected}
              tabIndex={i === selected ? 0 : -1}
              onClick={() => setSelected(i)}
              onKeyDown={(e) => changeTabWithKeys(e, i, workflowSteps.length, setSelected)}
            >
              <span className="workflow-step-number">
                {i < selected ? <Check size={17} /> : String(i + 1).padStart(2, "0")}
              </span>
              <span>{item.name}</span>
              {i < 4 && <ArrowRight size={15} />}
            </button>
          ))}
        </div>
        <div
          className="workflow-panel"
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${step.id}`}
          tabIndex={0}
        >
          <div className="workflow-panel-copy" key={step.id}>
            <h3>{step.title}</h3>
            <p>{step.description}</p>
          </div>
          <div className="workflow-receipt">
            <div className="workflow-receipt-top">
              <Receipt size={21} />
              <span>Table 05</span>
              <span>Example order</span>
            </div>
            <div className="workflow-progress-track">
              {[Receipt, ChefHat, Users, CheckCircle2, BarChart3].map((Icon, i) => (
                <span key={i} className={i <= selected ? "passed" : ""}>
                  <Icon size={20} />
                </span>
              ))}
            </div>
            <div className="workflow-output" key={`${step.id}-output`}>
              <strong>{step.output}</strong>
            </div>
            <div className="workflow-receipt-bottom">
              <span>Order &rarr; kitchen &rarr; floor &rarr; bill &rarr; insights</span>
              <Check size={14} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
export function PlatformBento() {
  return (
    <section className="web-section web-container platform-bento-section">
      <div className="web-section-top">
        <div className="web-heading">
          <h2>Tools for your restaurant.</h2>
          <p>Give each part of your team a workflow that connects with the rest.</p>
        </div>
        <a className="web-text-link" href="/features">
          All platform features
          <ArrowUpRight size={16} />
        </a>
      </div>
      <div className="platform-bento">
        <article className="bento-module bento-pos">
          <span className="bento-icon">
            <Receipt size={22} />
          </span>
          <h3>Billing and payments</h3>
          <p>Keep staff orders, dining groups, split bills and payment records together.</p>
          <a href="/features/billing" className="web-text-link">
            Explore billing
            <ArrowUpRight size={16} />
          </a>
          <div className="bento-bill-preview" aria-label="Illustrative sample bill">
            <div>
              <span>TABLE 05</span>
              <span>Sample bill</span>
            </div>
            <strong>
              Table 05.
              <br />
              Ready to settle.
            </strong>
            <ul>
              <li>
                <span>2 &times; Masala dosa</span>
                <b>INR 320</b>
              </li>
              <li>
                <span>2 &times; Filter coffee</span>
                <b>INR 160</b>
              </li>
            </ul>
            <div>
              <span>Sample total</span>
              <b>INR 480</b>
            </div>
            <span className="bento-payment-tags">
              Cash &nbsp; / &nbsp; UPI &nbsp; / &nbsp; Card
            </span>
          </div>
        </article>
        <article className="bento-module bento-kitchen">
          <span className="bento-icon">
            <ChefHat size={22} />
          </span>
          <div>
            <h3>Kitchen orders</h3>
            <p>Keep incoming orders and preparation status in view.</p>
            <a href="/features/kitchen" className="web-text-link">
              Connect the kitchen
              <ArrowUpRight size={16} />
            </a>
          </div>
          <div className="bento-tickets" aria-label="Illustrative kitchen tickets">
            <span>
              <b>#024</b>Preparing
            </span>
            <span>
              <b>#025</b>New order
            </span>
            <span>
              <b>#026</b>Ready
              <Check size={13} />
            </span>
          </div>
        </article>
        <article className="bento-module bento-stock">
          <span className="bento-icon">
            <Package size={22} />
          </span>
          <h3>Ingredient stock</h3>
          <p>Recipe costs, ingredient stock and reconciliation on eligible plans.</p>
          <a href="/features/inventory" className="web-text-link">
            Explore inventory
            <ArrowUpRight size={16} />
          </a>
          <div className="bento-stock-lines">
            <span>
              Rice <i style={{ width: "85%" }} />
            </span>
            <span>
              Paneer <i style={{ width: "60%" }} />
            </span>
            <span>
              Coffee <i style={{ width: "28%" }} />
            </span>
          </div>
        </article>
        <article className="bento-module bento-reports">
          <span className="bento-icon">
            <BarChart3 size={22} />
          </span>
          <h3>Sales reports</h3>
          <p>Review collections, daily sales and item performance.</p>
          <a href="/features/reports" className="web-text-link">
            Explore reports
            <ArrowUpRight size={16} />
          </a>
          <div className="bento-spark-bars" role="img" aria-label="Illustrative sample sales chart">
            {[32, 52, 42, 75, 58, 90, 70, 100, 82, 94].map((height, i) => (
              <i key={i} style={{ height: `${height}%` }} />
            ))}
          </div>
        </article>
      </div>
      <div className="platform-extra-links">
        <a href="/features/staff">
          <Users size={19} />
          <span>
            <strong>Staff roles and permissions</strong>
          </span>
          <ArrowUpRight size={17} />
        </a>
        <a href="/features/qr-ordering">
          <QrCode size={19} />
          <span>
            <strong>QR menus and ordering</strong>
          </span>
          <ArrowUpRight size={17} />
        </a>
      </div>
      <p className="web-media-note">
        Interface illustrations use sample data. Availability depends on your selected plan.
      </p>
    </section>
  );
}
export function HospitalitySection() {
  return (
    <section className="web-section hospitality-section">
      <div className="web-container hospitality-grid">
        <div className="hospitality-visual">
          <ModuleImage
            name="tables"
            alt="Tablo table workspace with occupied and available tables"
          />
        </div>
        <div>
          <h2>Built for the way you serve.</h2>
          <p>
            A neighbourhood cafe or a growing restaurant business. Find a starting point built
            around your team's daily work.
          </p>
          <div className="hospitality-solutions">
            {[
              ["Cafes", "cafes", "Keep the counter moving"],
              ["Restaurants", "restaurants", "Connect the floor and kitchen"],
              ["Cloud kitchens", "cloud-kitchens", "Focus on preparation and stock"],
              ["Restaurant chains", "restaurant-chains", "Support purchasing and transfers"],
            ].map(([name, slug, description]) => (
              <a href={`/solutions/${slug}`} key={slug}>
                <span>
                  <strong>{name}</strong>
                  <small>{description}</small>
                </span>
                <ArrowUpRight size={18} />
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
