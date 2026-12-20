import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  LayoutGrid,
  Package,
  Receipt,
  Coffee,
  UtensilsCrossed,
  GlassWater,
  Plus,
} from "lucide-react";

import type { ProductMode } from "./product-tour-data";
const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
const dishes = [
  { name: "Masala dosa", price: 160, category: "South Indian" },
  { name: "Paneer bowl", price: 240, category: "House favourites" },
  { name: "Filter coffee", price: 80, category: "Beverages" },
  { name: "Lime soda", price: 90, category: "Beverages" },
];
const tableData = [
  "Free",
  "Occupied",
  "Occupied",
  "Free",
  "Occupied",
  "Bill requested",
  "Occupied",
  "Free",
  "Occupied",
  "Occupied",
  "Free",
  "Occupied",
];
const tickets = [
  { id: "024", table: "05", items: ["2 Masala dosa", "2 Filter coffee"], status: "Preparing" },
  { id: "025", table: "03", items: ["1 Paneer bowl", "1 Lime soda"], status: "New" },
  { id: "026", table: "09", items: ["2 Paneer bowl", "2 Filter coffee"], status: "Preparing" },
];
function TableMap({
  selected,
  onSelect,
}: {
  selected?: number;
  onSelect?: (index: number) => void;
}) {
  return (
    <div className="console-table-map">
      {tableData.map((status, i) => {
        const content = (
          <>
            <span className="console-table-number">{String(i + 1).padStart(2, "0")}</span>
            <span>{status}</span>
          </>
        );
        return onSelect ? (
          <button
            key={i}
            className={`console-table ${status === "Free" ? "is-free" : status === "Bill requested" ? "is-bill" : "is-occupied"} ${selected === i ? "is-selected" : ""}`}
            onClick={() => onSelect(i)}
            aria-pressed={selected === i}
            aria-label={`Table ${i + 1}, ${status}`}
          >
            {content}
          </button>
        ) : (
          <div
            key={i}
            className={`console-table ${status === "Free" ? "is-free" : status === "Bill requested" ? "is-bill" : "is-occupied"}`}
          >
            {content}
          </div>
        );
      })}
    </div>
  );
}
export function ProductPreview({ mode }: { mode: ProductMode }) {
  const [quantities, setQuantities] = useState([2, 0, 2, 0]);
  const [ready, setReady] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState(4);
  const [lowOnly, setLowOnly] = useState(false);
  const [week, setWeek] = useState(false);
  const total = quantities.reduce((sum, quantity, i) => sum + quantity * dishes[i].price, 0);
  if (mode === "pos")
    return (
      <div className="console-pos">
        <div>
          <div className="console-section-title">
            <span>Menu favourites</span>
            <span>Table 05</span>
          </div>
          <div className="console-menu-grid">
            {dishes.map((dish, i) => (
              <button
                key={dish.name}
                className="console-menu-item"
                onClick={() =>
                  setQuantities((q) => q.map((value, n) => (n === i ? value + 1 : value)))
                }
                aria-label={`Add ${dish.name} to sample bill`}
              >
                <span className={`console-dish console-dish-${i}`}>
                  {i < 2 ? (
                    <UtensilsCrossed size={24} />
                  ) : i === 2 ? (
                    <Coffee size={24} />
                  ) : (
                    <GlassWater size={24} />
                  )}
                </span>
                <strong>{dish.name}</strong>
                <span>{dish.category}</span>
                <div>
                  <b>{money(dish.price)}</b>
                  <Plus size={15} />
                </div>
              </button>
            ))}
          </div>
        </div>
        <aside className="console-bill">
          <div className="console-section-title">
            <span>Sample bill</span>
            <Receipt size={15} />
          </div>
          <p>Table 05 &middot; 2 guests</p>
          <ul>
            {dishes.map(
              (dish, i) =>
                quantities[i] > 0 && (
                  <li key={dish.name}>
                    <span>
                      {quantities[i]} &times; {dish.name}
                    </span>
                    <strong>{money(quantities[i] * dish.price)}</strong>
                  </li>
                ),
            )}
          </ul>
          <div className="console-bill-total">
            <span>Total</span>
            <strong aria-live="polite">{money(total)}</strong>
          </div>
          <div className="console-payment-options">
            <span>Cash</span>
            <span>UPI</span>
            <span>Card</span>
          </div>
          <button className="console-reset" onClick={() => setQuantities([2, 0, 2, 0])}>
            Reset sample bill
          </button>
          <small>Interactive example. No payment is taken.</small>
        </aside>
      </div>
    );
  if (mode === "kitchen")
    return (
      <div>
        <div className="console-section-title">
          <span>Preparation queue</span>
          <span aria-live="polite">{tickets.length - ready.length} open tickets</span>
        </div>
        <div className="console-kitchen-tickets">
          {tickets.map((ticket) => (
            <article
              className={`console-ticket ${ready.includes(ticket.id) ? "ticket-ready" : ""}`}
              key={ticket.id}
            >
              <div>
                <strong>#{ticket.id}</strong>
                <span>Table {ticket.table}</span>
              </div>
              <span className="console-status">
                {ready.includes(ticket.id) ? "Ready" : ticket.status}
              </span>
              <ul>
                {ticket.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <button
                disabled={ready.includes(ticket.id)}
                onClick={() => setReady((r) => [...r, ticket.id])}
              >
                {ready.includes(ticket.id) ? (
                  <>
                    <CheckCircle2 size={14} />
                    Ready for service
                  </>
                ) : (
                  <>
                    Mark ready
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </article>
          ))}
        </div>
        <p className="console-help">Try marking a ticket ready. Changes stay inside this sample.</p>
      </div>
    );
  if (mode === "tables")
    return (
      <div className="console-floor">
        <div>
          <div className="console-section-title">
            <span>Dining floor</span>
            <span>Main room</span>
          </div>
          <TableMap selected={selectedTable} onSelect={setSelectedTable} />
          <div className="console-legend">
            <span>
              <i className="legend-free" />
              Free
            </span>
            <span>
              <i />
              Occupied
            </span>
            <span>
              <i className="legend-bill" />
              Bill requested
            </span>
          </div>
        </div>
        <aside className="console-table-detail" aria-live="polite">
          <LayoutGrid size={25} />
          <h4>Table {String(selectedTable + 1).padStart(2, "0")}</h4>
          <span className="console-status">{tableData[selectedTable]}</span>
          <dl>
            <div>
              <dt>Guests</dt>
              <dd>
                {tableData[selectedTable] === "Free" ? "Not seated" : (selectedTable % 3) + 2}
              </dd>
            </div>
            <div>
              <dt>Service</dt>
              <dd>{tableData[selectedTable] === "Free" ? "Ready to seat" : "Dine-in"}</dd>
            </div>
            <div>
              <dt>Sample bill</dt>
              <dd>
                {tableData[selectedTable] === "Free" ? money(0) : money(320 + selectedTable * 80)}
              </dd>
            </div>
          </dl>
          <small>Select another table to explore.</small>
        </aside>
      </div>
    );
  if (mode === "inventory") {
    const stock = [
      { name: "Basmati rice", unit: "kg", qty: 24, level: 10 },
      { name: "Coffee beans", unit: "kg", qty: 1.5, level: 3 },
      { name: "Paneer", unit: "kg", qty: 6, level: 4 },
      { name: "Cooking oil", unit: "L", qty: 2, level: 5 },
    ];
    const visible = lowOnly ? stock.filter((s) => s.qty < s.level) : stock;
    return (
      <div>
        <div className="console-section-title">
          <span>Ingredient stock</span>
          <button
            className={`console-filter ${lowOnly ? "selected" : ""}`}
            onClick={() => setLowOnly(!lowOnly)}
            aria-pressed={lowOnly}
          >
            {lowOnly ? "Show all ingredients" : "Low stock only"}
          </button>
        </div>
        <div className="console-stock-summary">
          <span>
            <Package size={18} />4 sample ingredients
          </span>
          <span>2 need attention</span>
        </div>
        <div className="console-stock-list" aria-live="polite">
          {visible.map((item) => (
            <div className="console-stock-row" key={item.name}>
              <span className="console-stock-icon">
                <Package size={18} />
              </span>
              <div>
                <strong>{item.name}</strong>
                <span>
                  Reorder level: {item.level} {item.unit}
                </span>
              </div>
              <b>
                {item.qty} {item.unit}
              </b>
              <span className={`console-status ${item.qty < item.level ? "is-low" : ""}`}>
                {item.qty < item.level ? "Low stock" : "In stock"}
              </span>
            </div>
          ))}
        </div>
        <p className="console-help">Example quantities. Inventory features depend on your plan.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="console-section-title">
        <span>Sales & collections</span>
        <div className="console-period" role="group" aria-label="Sample reporting period">
          <button aria-pressed={!week} onClick={() => setWeek(false)}>
            Today
          </button>
          <button aria-pressed={week} onClick={() => setWeek(true)}>
            This week
          </button>
        </div>
      </div>
      <div className="console-metrics">
        <div>
          <span>Collections</span>
          <strong aria-live="polite">{money(week ? 112680 : 18450)}</strong>
        </div>
        <div>
          <span>Settled bills</span>
          <strong>{week ? 146 : 24}</strong>
        </div>
        <div>
          <span>Average bill</span>
          <strong>{money(week ? 772 : 769)}</strong>
        </div>
      </div>
      <div
        className="console-chart"
        role="img"
        aria-label={
          week ? "Sample weekly collections bar chart" : "Sample daily collections bar chart"
        }
      >
        {(week ? [42, 58, 47, 73, 63, 90, 78] : [25, 38, 72, 52, 84, 68, 93]).map((height, i) => (
          <div key={i}>
            <div style={{ height: `${height}%` }} />
            <span>
              {week
                ? ["M", "T", "W", "T", "F", "S", "S"][i]
                : ["10a", "12p", "2p", "4p", "6p", "8p", "10p"][i]}
            </span>
          </div>
        ))}
      </div>
      <div className="console-report-footer">
        <span>Cash &middot; UPI &middot; Card</span>
        <span>Sample collections breakdown</span>
      </div>
    </div>
  );
}
