export type FestivalEffect =
  | "christmas"
  | "stars"
  | "kite"
  | "colours"
  | "crescent"
  | "flowers"
  | "vishu"
  | "onam"
  | "diya"
  | "tricolour"
  | "leaf"
  | "feather";
export type Festival = {
  id: string;
  name: string;
  effect: FestivalEffect;
  regions: readonly string[];
  priority: number;
  enabled: boolean;
  annual?: readonly [string, string];
  windows?: readonly (readonly [string, string])[];
  moonDependent?: boolean;
};

// Site-wide presentation settings, not visitor geolocation. No storage/tracking.
// Movable dates must be reviewed annually; unlisted years deliberately stay plain.
export const festivalSettings = {
  enabled: true,
  regions: ["IN", "IN-KL"] as readonly string[],
  override: "auto" as string, // "auto", "off", or an enabled festival id
};

export const festivalSources = {
  india2026: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2187285&lang=2&reg=48",
  india2027: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2333136&lang=2&reg=48",
  kerala2026:
    "https://gad.kerala.gov.in/sites/default/files/inline-files/public-holidays-2026_0.pdf",
  kerala2027: "https://gad.kerala.gov.in/sites/default/files/inline-files/diary27.pdf",
};

const india = ["IN"];
const kerala = ["IN-KL"];
// These are inclusive decorative windows, not declarations of public holidays.
// Broader Diwali windows accommodate the Kerala and national observance dates.
export const festivalCalendar: readonly Festival[] = [
  {
    id: "christmas",
    name: "Christmas",
    effect: "christmas",
    regions: india,
    priority: 80,
    enabled: true,
    annual: ["12-14", "12-27"],
  },
  {
    id: "new-year",
    name: "New Year",
    effect: "stars",
    regions: india,
    priority: 75,
    enabled: true,
    annual: ["12-31", "01-02"],
  },
  {
    id: "republic-day",
    name: "Republic Day",
    effect: "tricolour",
    regions: india,
    priority: 100,
    enabled: true,
    annual: ["01-26", "01-26"],
  },
  {
    id: "independence-day",
    name: "Independence Day",
    effect: "tricolour",
    regions: india,
    priority: 100,
    enabled: true,
    annual: ["08-15", "08-15"],
  },
  {
    id: "kerala-piravi",
    name: "Kerala Piravi",
    effect: "leaf",
    regions: kerala,
    priority: 90,
    enabled: true,
    annual: ["11-01", "11-01"],
  },
  {
    id: "pongal-sankranti",
    name: "Pongal and Makar Sankranti",
    effect: "kite",
    regions: india,
    priority: 65,
    enabled: true,
    windows: [
      ["2026-01-14", "2026-01-16"],
      ["2027-01-14", "2027-01-16"],
    ],
  },
  {
    id: "maha-shivaratri",
    name: "Maha Shivaratri",
    effect: "flowers",
    regions: india,
    priority: 60,
    enabled: true,
    windows: [
      ["2026-02-15", "2026-02-15"],
      ["2027-03-06", "2027-03-06"],
    ],
  },
  {
    id: "holi",
    name: "Holi",
    effect: "colours",
    regions: india,
    priority: 70,
    enabled: true,
    windows: [
      ["2026-03-03", "2026-03-05"],
      ["2027-03-22", "2027-03-24"],
    ],
  },
  {
    id: "ugadi",
    name: "Ugadi and Gudi Padwa",
    effect: "leaf",
    regions: india,
    priority: 60,
    enabled: true,
    windows: [
      ["2026-03-19", "2026-03-19"],
      ["2027-04-07", "2027-04-07"],
    ],
  },
  {
    id: "eid-fitr",
    name: "Eid al-Fitr",
    effect: "crescent",
    regions: india,
    priority: 80,
    enabled: true,
    moonDependent: true,
    windows: [
      ["2026-03-20", "2026-03-21"],
      ["2027-03-10", "2027-03-11"],
    ],
  },
  {
    id: "ram-navami",
    name: "Ram Navami",
    effect: "flowers",
    regions: india,
    priority: 60,
    enabled: true,
    windows: [
      ["2026-03-26", "2026-03-26"],
      ["2027-04-15", "2027-04-15"],
    ],
  },
  {
    id: "easter",
    name: "Easter",
    effect: "flowers",
    regions: india,
    priority: 70,
    enabled: true,
    windows: [
      ["2026-04-05", "2026-04-06"],
      ["2027-03-28", "2027-03-29"],
    ],
  },
  {
    id: "vishu",
    name: "Vishu",
    effect: "vishu",
    regions: kerala,
    priority: 90,
    enabled: true,
    windows: [
      ["2026-04-14", "2026-04-16"],
      ["2027-04-14", "2027-04-16"],
    ],
  },
  {
    id: "buddha-purnima",
    name: "Buddha Purnima",
    effect: "flowers",
    regions: india,
    priority: 60,
    enabled: true,
    windows: [
      ["2026-05-01", "2026-05-01"],
      ["2027-05-20", "2027-05-20"],
    ],
  },
  {
    id: "eid-adha",
    name: "Eid al-Adha",
    effect: "crescent",
    regions: india,
    priority: 80,
    enabled: true,
    moonDependent: true,
    windows: [
      ["2026-05-27", "2026-05-28"],
      ["2027-05-17", "2027-05-18"],
    ],
  },
  {
    id: "onam",
    name: "Onam",
    effect: "onam",
    regions: kerala,
    priority: 90,
    enabled: true,
    windows: [
      ["2026-08-24", "2026-08-28"],
      ["2027-09-10", "2027-09-14"],
    ],
  },
  {
    id: "raksha-bandhan",
    name: "Raksha Bandhan",
    effect: "flowers",
    regions: india,
    priority: 60,
    enabled: true,
    windows: [
      ["2026-08-28", "2026-08-28"],
      ["2027-08-17", "2027-08-17"],
    ],
  },
  {
    id: "janmashtami",
    name: "Sreekrishna Jayanthi / Janmashtami",
    effect: "feather",
    regions: india,
    priority: 65,
    enabled: true,
    windows: [
      ["2026-09-04", "2026-09-04"],
      ["2027-08-24", "2027-08-25"],
    ],
  },
  {
    id: "ganesh-chaturthi",
    name: "Ganesh Chaturthi",
    effect: "flowers",
    regions: india,
    priority: 65,
    enabled: true,
    windows: [
      ["2026-09-14", "2026-09-14"],
      ["2027-09-04", "2027-09-04"],
    ],
  },
  {
    id: "navratri",
    name: "Navratri and Vijayadashami",
    effect: "flowers",
    regions: india,
    priority: 70,
    enabled: true,
    windows: [
      ["2026-10-18", "2026-10-21"],
      ["2027-10-06", "2027-10-10"],
    ],
  },
  {
    id: "diwali",
    name: "Diwali",
    effect: "diya",
    regions: india,
    priority: 80,
    enabled: true,
    windows: [
      ["2026-11-06", "2026-11-09"],
      ["2027-10-27", "2027-10-30"],
    ],
  },
  {
    id: "guru-nanak-jayanti",
    name: "Guru Nanak Jayanti",
    effect: "flowers",
    regions: india,
    priority: 60,
    enabled: true,
    windows: [
      ["2026-11-24", "2026-11-24"],
      ["2027-11-14", "2027-11-14"],
    ],
  },
];

const istDate = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function festivalDateKey(date: Date): string {
  if (!Number.isFinite(date.getTime())) return "";
  const parts = Object.fromEntries(
    istDate.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function resolveFestival(
  date: Date,
  settings = festivalSettings,
  calendar = festivalCalendar,
): Festival | null {
  if (!settings.enabled || settings.override === "off") return null;
  const available = calendar.filter(
    (item) => item.enabled && item.regions.some((region) => settings.regions.includes(region)),
  );
  if (settings.override !== "auto")
    return available.find((item) => item.id === settings.override) ?? null;
  const key = festivalDateKey(date);
  if (!key) return null;
  const day = key.slice(5);
  return (
    available
      .filter((item) => {
        if (item.annual) {
          const [start, end] = item.annual;
          return start <= end ? day >= start && day <= end : day >= start || day <= end;
        }
        return item.windows?.some(([start, end]) => key >= start && key <= end);
      })
      .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0] ?? null
  );
}
export function nextFestivalCheck(date: Date): number {
  const key = festivalDateKey(date);
  return key
    ? Math.max(1000, Date.parse(`${key}T00:00:00+05:30`) + 86400000 - date.getTime() + 100)
    : 60000;
}
