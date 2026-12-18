import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  Menu,
  Moon,
  Sun,
  X,
  Receipt,
  ChefHat,
  Package,
  BarChart3,
  Users,
  QrCode,
  Coffee,
  Building2,
  UtensilsCrossed,
  BookOpen,
  LifeBuoy,
  Info,
  Check,
  Palette,
  PlugZap,
} from "lucide-react";
import { BrandLogo } from "./brand";
import "./navigation-polish.css";
const groups = [
  {
    label: "POS",
    overview: "/features",
    description: "Your daily restaurant essentials.",
    links: [
      {
        href: "/features/billing",
        name: "Billing & tables",
        text: "Bills, dining groups and payment records",
        icon: Receipt,
      },
      {
        href: "/features/kitchen",
        name: "Kitchen display",
        text: "Tickets, preparation and ready alerts",
        icon: ChefHat,
      },
      {
        href: "/features/qr-ordering",
        name: "QR ordering & menus",
        text: "Digital menus and table QR codes",
        icon: QrCode,
      },
      {
        href: "/features/reports",
        name: "Reports",
        text: "Sales and payment collections",
        icon: BarChart3,
      },
      {
        href: "/features/staff",
        name: "Staff order taking",
        text: "Tools for the floor and counter",
        icon: Users,
      },
    ],
  },
  {
    label: "More tools",
    overview: "/pricing#service-scope",
    description: "Clear scope. No surprise add-ons.",
    links: [
      {
        href: "/features/inventory",
        name: "Inventory & purchasing",
        text: "Stock, recipes, suppliers and transfers",
        icon: Package,
      },
      {
        href: "/pricing#plan-comparison",
        name: "Parcel & advanced service",
        text: "See the exact plan inclusions",
        icon: Receipt,
      },
      {
        href: "/pricing#guest-feedback",
        name: "Guest feedback",
        text: "QR visit feedback, separate from CRM",
        icon: Users,
      },
      {
        href: "/pricing#service-scope",
        name: "Setup & connections",
        text: "Equipment, services and integration scope",
        icon: PlugZap,
      },
    ],
  },
  {
    label: "Outlet types",
    overview: "/solutions",
    description: "Built around the way you serve.",
    links: [
      {
        href: "/solutions/restaurants",
        name: "Restaurants & fine dining",
        text: "A connected floor and kitchen",
        icon: UtensilsCrossed,
      },
      {
        href: "/solutions/cafes",
        name: "Cafes & quick service",
        text: "Keep the counter moving",
        icon: Coffee,
      },
      {
        href: "/solutions/cloud-kitchens",
        name: "Cloud kitchens",
        text: "Preparation and ingredient planning",
        icon: ChefHat,
      },
      {
        href: "/solutions/restaurant-chains",
        name: "Restaurant chains",
        text: "Purchasing and stock across outlets",
        icon: Building2,
      },
    ],
  },
  {
    label: "Resources",
    overview: "/resources",
    description: "Useful knowledge for your next service.",
    links: [
      {
        href: "/resources",
        name: "Practical guides",
        text: "Menus, service and recipe costing",
        icon: BookOpen,
      },
      {
        href: "/customer-stories",
        name: "Service examples",
        text: "Illustrative restaurant workflows",
        icon: LifeBuoy,
      },
      { href: "/about", name: "Meet Tablo", text: "Our approach to connected service", icon: Info },
    ],
  },
];
export function WebsiteHeader({
  theme,
  onThemeChange,
  page,
}: {
  theme: "default" | "light" | "dark";
  onThemeChange: (theme: "default" | "light" | "dark") => void;
  page: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    },
    [],
  );
  function hoverMenu(element: HTMLDetailsElement, entering: boolean, pointerType: string) {
    if (pointerType !== "mouse" || !window.matchMedia("(hover: hover) and (pointer: fine)").matches)
      return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    if (entering) element.open = true;
    else
      hoverTimer.current = setTimeout(() => {
        if (!element.matches(":focus-within")) element.open = false;
      }, 180);
  }
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) {
        headerRef.current
          ?.querySelectorAll<HTMLDetailsElement>("details[open]")
          .forEach((d) => (d.open = false));
        setMobileOpen(false);
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  function closeMenus() {
    headerRef.current
      ?.querySelectorAll<HTMLDetailsElement>("details[open]")
      .forEach((d) => (d.open = false));
    setMobileOpen(false);
  }
  return (
    <header
      ref={headerRef}
      className="web-header platform-header"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          const open = headerRef.current?.querySelector<HTMLDetailsElement>("details[open]");
          if (open) {
            open.open = false;
            open.querySelector("summary")?.focus();
          } else {
            setMobileOpen(false);
            menuRef.current?.focus();
          }
        }
      }}
    >
      <div className="web-container web-header-inner">
        <a className="web-brand" href="/" aria-label="Tablo home">
          <BrandLogo seasonal />
        </a>
        <nav className="platform-navigation" aria-label="Main navigation">
          {groups.map((group) => (
            <details
              className={`platform-nav-group ${group.label === "POS" ? "nav-products" : ""}`}
              name="tablo-desktop-nav"
              key={group.label}
              onPointerEnter={(e) => hoverMenu(e.currentTarget, true, e.pointerType)}
              onPointerLeave={(e) => hoverMenu(e.currentTarget, false, e.pointerType)}
            >
              <summary
                onClick={(event) => {
                  if (
                    event.detail > 0 &&
                    event.currentTarget.parentElement?.hasAttribute("open") &&
                    window.matchMedia("(hover: hover) and (pointer: fine)").matches
                  )
                    event.preventDefault();
                }}
              >
                {group.label}
                <ChevronDown size={12} />
              </summary>
              <div
                className={`platform-dropdown ${group.label === "Resources" ? "platform-dropdown-small" : ""}`}
              >
                <div className="platform-dropdown-heading">
                  <span>{group.label.toUpperCase()}</span>
                  <strong>{group.description}</strong>
                </div>
                <div className="platform-dropdown-links">
                  {group.links.map(({ href, name, text, icon: Icon }) => (
                    <a href={href} key={href} onClick={closeMenus}>
                      <span>
                        <Icon size={19} />
                      </span>
                      <div>
                        <strong>{name}</strong>
                        <small>{text}</small>
                      </div>
                      <ArrowUpRight size={14} />
                    </a>
                  ))}
                </div>
                <a href={group.overview} className="platform-dropdown-footer" onClick={closeMenus}>
                  Explore all {group.label.toLowerCase()}
                  <ArrowUpRight size={15} />
                </a>
              </div>
            </details>
          ))}
          <a
            href="/pricing"
            className="nav-explained-link"
            aria-label="Pricing"
            aria-describedby="nav-pricing-help"
            aria-current={page === "pricing" ? "page" : undefined}
          >
            Pricing
            <span id="nav-pricing-help" role="tooltip" className="nav-hover-explanation">
              Compare Basic, Plus and Premium yearly plans.
            </span>
          </a>
          <a
            href="/contact"
            className="nav-explained-link"
            aria-label="Contact"
            aria-describedby="nav-contact-help"
            aria-current={page === "contact" ? "page" : undefined}
          >
            Contact
            <span id="nav-contact-help" role="tooltip" className="nav-hover-explanation">
              Ask about Tablo or arrange a personal walkthrough.
            </span>
          </a>
        </nav>
        <div className="web-header-actions">
          <details
            className="theme-picker"
            name="tablo-desktop-nav"
            onToggle={(e) => {
              if (e.currentTarget.open) setMobileOpen(false);
            }}
          >
            <summary
              className="web-theme"
              aria-label={`Choose website theme, current theme ${theme}`}
            >
              <span className="theme-trigger-icon" key={theme}>
                {theme === "dark" ? (
                  <Moon size={15} />
                ) : theme === "light" ? (
                  <Sun size={15} />
                ) : (
                  <Palette size={15} />
                )}
              </span>
              <span>{theme.charAt(0).toUpperCase() + theme.slice(1)}</span>
              <ChevronDown size={12} />
            </summary>
            <div className="theme-picker-panel">
              <div role="group" aria-label="Website theme choices">
                {(
                  [
                    {
                      id: "default",
                      name: "Default",
                      icon: Palette,
                    },
                    {
                      id: "light",
                      name: "Light",
                      icon: Sun,
                    },
                    {
                      id: "dark",
                      name: "Dark",
                      icon: Moon,
                    },
                  ] as const
                ).map(({ id, name, icon: Icon }) => (
                  <button
                    type="button"
                    key={id}
                    aria-label={`Use ${name} theme`}
                    aria-pressed={theme === id}
                    onClick={(e) => {
                      const details = e.currentTarget.closest("details");
                      if (details) {
                        details.open = false;
                        details.querySelector("summary")?.focus();
                      }
                      onThemeChange(id);
                    }}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span className="theme-choice-copy">{name}</span>
                    {theme === id ? (
                      <Check size={16} className="theme-choice-check" />
                    ) : (
                      <span className="theme-choice-empty" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </details>
          <a href="/auth" className="web-login">
            Sign in
          </a>
          <a href={page === "home" ? "#request-demo" : "/book-demo"} className="web-header-demo">
            Book A Demo
          </a>
          <button
            ref={menuRef}
            className="web-menu-button"
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileOpen}
            aria-controls="tablo-mobile-navigation"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>
      {mobileOpen && (
        <nav
          id="tablo-mobile-navigation"
          className="platform-mobile-nav"
          aria-label="Mobile navigation"
        >
          {groups.map((group) => (
            <details name="tablo-mobile-nav" key={group.label}>
              <summary>
                {group.label}
                <ChevronDown size={15} />
              </summary>
              {group.links.map((link) => (
                <a href={link.href} onClick={closeMenus} key={link.href}>
                  <span className="mobile-nav-explanation">
                    <strong>{link.name}</strong>
                    <small>{link.text}</small>
                  </span>
                  <ArrowUpRight size={14} />
                </a>
              ))}
              <a href={group.overview} onClick={closeMenus}>
                Explore all {group.label.toLowerCase()}
              </a>
            </details>
          ))}
          <a href="/pricing" onClick={closeMenus}>
            Pricing
            <ArrowUpRight size={16} />
          </a>
          <a href="/contact" onClick={closeMenus}>
            Contact
            <ArrowUpRight size={16} />
          </a>
          <div className="platform-mobile-actions">
            <a className="web-button" href="/book-demo">
              Book A Demo
              <ArrowUpRight size={15} />
            </a>
            <a className="web-button web-button-secondary" href="/auth">
              Staff sign in
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
