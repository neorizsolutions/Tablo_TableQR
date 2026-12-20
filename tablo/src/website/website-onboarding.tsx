import { useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import "./website-onboarding.css";

const walkthroughs = [
  {
    name: "Billing",
    href: "/features/billing",
    steps: [
      {
        title: "Choose a table",
        text: "The billing desk lists occupied and available tables. Open a table to review its bill.",
        image: "/media/walkthroughs/billing-tables-v1.webp",
        width: 1400,
        height: 900,
      },
      {
        title: "Review items and payments",
        text: "Review a dining group's items and total, then choose cash, UPI, card or mixed payment collection.",
        image: "/media/admin/billing-1440-v2.webp",
        width: 1440,
        height: 930,
      },
    ],
  },
  {
    name: "Kitchen",
    href: "/features/kitchen",
    steps: [
      {
        title: "Review incoming tickets",
        text: "Each ticket shows the table, ordered items and current status. Filters help the kitchen focus on the work in progress.",
        image: "/media/admin/kitchen-1400-v2.webp",
        width: 1400,
        height: 900,
      },
      {
        title: "Track preparation",
        text: "The captured ticket is now marked Preparing. The kitchen can move it to Ready when the food is prepared.",
        image: "/media/walkthroughs/kitchen-preparing-v1.webp",
        width: 1400,
        height: 900,
      },
    ],
  },
  {
    name: "Inventory",
    href: "/features/inventory",
    steps: [
      {
        title: "Review ingredient stock",
        text: "See ingredient quantities, unit costs and stock thresholds in the inventory workspace.",
        image: "/media/admin/inventory-1400-v2.webp",
        width: 1400,
        height: 900,
      },
      {
        title: "Review recipe costs",
        text: "Recipe cards show ingredient quantities, yield and calculated costs alongside the dish price.",
        image: "/media/walkthroughs/inventory-recipes-v1.webp",
        width: 1400,
        height: 900,
      },
      {
        title: "Prepare a stock count",
        text: "Start a physical stocktake to compare counted quantities with the recorded balances before reviewing adjustments.",
        image: "/media/walkthroughs/inventory-stocktake-v1.webp",
        width: 1400,
        height: 900,
      },
    ],
  },
] as const;

export function ProductWalkthroughs() {
  const [selected, setSelected] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const id = useId();
  const tour = walkthroughs[selected];
  const step = tour.steps[stepIndex];
  function select(index: number) {
    setSelected(index);
    setStepIndex(0);
  }
  return (
    <section
      className="web-section web-container product-walkthroughs"
      id="product-tour"
      aria-labelledby={`${id}-title`}
    >
      <div className="web-heading">
        <h2 id={`${id}-title`}>Take a closer look at Tablo.</h2>
        <p>Follow billing, kitchen preparation and inventory through actual product screens.</p>
      </div>
      <div className="walkthrough-tabs" role="tablist" aria-label="Product walkthroughs">
        {walkthroughs.map((item, index) => (
          <button
            key={item.name}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={selected === index}
            aria-controls={`${id}-panel`}
            tabIndex={selected === index ? 0 : -1}
            onClick={() => select(index)}
            onKeyDown={(event) => {
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % walkthroughs.length;
              else if (event.key === "ArrowLeft")
                next = (index + walkthroughs.length - 1) % walkthroughs.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = walkthroughs.length - 1;
              else return;
              event.preventDefault();
              select(next);
              event.currentTarget.parentElement
                ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                [next]?.focus();
            }}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div
        className="walkthrough-panel"
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${selected}`}
        tabIndex={0}
      >
        <div className="walkthrough-copy">
          <ol className="walkthrough-steps" aria-label={`${tour.name} walkthrough steps`}>
            {tour.steps.map((item, index) => (
              <li key={item.title}>
                <button
                  type="button"
                  aria-current={index === stepIndex ? "step" : undefined}
                  onClick={() => setStepIndex(index)}
                >
                  <span>{index + 1}.</span>
                  {item.title}
                </button>
              </li>
            ))}
          </ol>
          <div className="walkthrough-description" aria-live="polite" aria-atomic="true">
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </div>
          <a className="web-text-link" href={tour.href}>
            More about {tour.name.toLowerCase()}
          </a>
          <div className="walkthrough-next">
            <button
              type="button"
              aria-label="Previous walkthrough step"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex(stepIndex - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <span>
              {stepIndex + 1} of {tour.steps.length}
            </span>
            <button
              type="button"
              aria-label="Next walkthrough step"
              disabled={stepIndex === tour.steps.length - 1}
              onClick={() => setStepIndex(stepIndex + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <figure className="walkthrough-figure">
          <button
            type="button"
            ref={launch}
            onClick={() => {
              setExpanded(true);
              dialog.current?.showModal();
            }}
            aria-label={`Enlarge ${tour.name.toLowerCase()} screenshot: ${step.title}`}
            aria-haspopup="dialog"
          >
            <img
              key={step.image}
              src={step.image}
              width={step.width}
              height={step.height}
              alt={`Tablo ${tour.name.toLowerCase()}: ${step.title}`}
              loading="lazy"
              decoding="async"
            />
            <span className="walkthrough-enlarge">
              <Expand size={15} /> Enlarge screen
            </span>
          </button>
          <figcaption>
            Captured Tablo workspace. Figures are recorded examples; features vary by plan.
          </figcaption>
        </figure>
      </div>
      <dialog
        ref={dialog}
        className="walkthrough-dialog"
        aria-labelledby={`${id}-dialog-title`}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            dialog.current?.close();
        }}
        onClose={() => {
          setExpanded(false);
          launch.current?.focus();
        }}
      >
        <div className="walkthrough-dialog-heading">
          <h2 id={`${id}-dialog-title`}>{step.title}</h2>
          <button
            type="button"
            aria-label="Close walkthrough screenshot"
            onClick={() => dialog.current?.close()}
          >
            <X size={22} />
          </button>
        </div>
        {expanded && (
          <div
            className="walkthrough-dialog-image"
            tabIndex={0}
            role="region"
            aria-label="Enlarged product screenshot. Scroll to explore the interface."
          >
            <img
              src={step.image}
              width={step.width}
              height={step.height}
              alt={`Tablo ${tour.name.toLowerCase()}: ${step.title}`}
            />
          </div>
        )}
        <div className="walkthrough-dialog-footer">
          <button
            type="button"
            aria-label="Previous enlarged walkthrough step"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex(stepIndex - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <p>
            {stepIndex + 1} of {tour.steps.length}
            <span>Scroll across the image to see the full screen.</span>
          </p>
          <button
            type="button"
            aria-label="Next enlarged walkthrough step"
            disabled={stepIndex === tour.steps.length - 1}
            onClick={() => setStepIndex(stepIndex + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </dialog>
    </section>
  );
}

export function GettingStarted() {
  return (
    <section className="web-section web-tinted" id="getting-started">
      <div className="web-container">
        <div className="web-heading">
          <h2>Getting started.</h2>
          <p>A practical plan for moving your restaurant onto Tablo.</p>
        </div>
        <ol className="website-setup-steps">
          <li>
            <h3>Choose your setup</h3>
            <p>
              Request a one-month free Premium trial. Our team creates your workspace and the trial
              starts then. Discuss your service style, devices and printers before rollout.
            </p>
          </li>
          <li>
            <h3>Prepare your workspace</h3>
            <p>
              Set up menu items, prices and tables. Add staff accounts and assign access for the
              counter, floor and kitchen.
            </p>
          </li>
          <li>
            <h3>Run a test service</h3>
            <p>
              Walk through an order with your team, follow it in the kitchen and check billing.
              Confirm any printing setup before your first live service.
            </p>
          </li>
        </ol>
        <a className="web-text-link" href="#request-demo">
          Discuss your setup
        </a>
      </div>
    </section>
  );
}

export function DeviceCompatibility() {
  return (
    <section className="web-section web-container device-compatibility" id="device-compatibility">
      <div className="web-heading">
        <h2>Plan your devices.</h2>
        <p>Tablo runs in a browser. Check your restaurant's full setup during the demo.</p>
      </div>
      <dl className="website-device-list">
        <div>
          <dt>Counter and back office</dt>
          <dd>
            Use a desktop or laptop with an up-to-date browser for administration, billing and
            reports. An internet connection is required.
          </dd>
        </div>
        <div>
          <dt>Floor and kitchen</dt>
          <dd>
            Staff and kitchen screens use responsive browser layouts. Review them on your intended
            tablet or workstation before rollout; keep the workspace open for live updates.
          </dd>
        </div>
        <div>
          <dt>Guests' phones</dt>
          <dd>
            Guests scan the table QR and open the menu in their phone's browser. No Tablo app
            download is required.
          </dd>
        </div>
        <div>
          <dt>Receipts and kitchen printers</dt>
          <dd>
            Browser receipt printing is available. ESC/POS printing uses a configured local print
            agent with a network printer or operating-system print queue. Confirm your exact printer
            model and connection before purchasing hardware.
          </dd>
        </div>
      </dl>
      <a className="web-text-link" href="#request-demo">
        Ask about your devices
      </a>
    </section>
  );
}
