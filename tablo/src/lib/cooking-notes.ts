export const spiceLevels = ["Mild", "Slightly spicy", "Spicy", "Extra spicy"];
export const noteLimit = 200;

export function spiceChoice(value: string) {
  const first = value.split(",", 1)[0].trim().toLowerCase();
  return spiceLevels.find((level) => level.toLowerCase() === first);
}

export function withSpice(value: string, level: string) {
  const current = spiceChoice(value);
  const remaining = current ? value.split(",").slice(1).join(",").trim() : value.trim();
  return [current === level ? "" : level, remaining].filter(Boolean).join(", ");
}

type Line = { lineId: string; specialInstructions?: string };

// Keep modifiers, price, course, release timing and packing on both portions.
export function editNote<T extends Line>(
  lines: T[],
  id: string,
  note: string,
  one: boolean,
  count: (line: T) => number,
  resize: (line: T, n: number) => T,
  key: (line: T) => string,
  newId?: string,
): T[] {
  const target = lines.find((line) => line.lineId === id);
  if (!target || note.trim() === (target.specialInstructions ?? "")) return lines;
  const quantity = count(target);
  const split = one && quantity > 1;
  const edited = resize(
    { ...target, specialInstructions: note.trim() || undefined },
    split ? 1 : quantity,
  );
  const identity = key(edited);
  if (identity === key(target))
    return lines.map((line) =>
      line === target ? { ...line, specialInstructions: edited.specialInstructions } : line,
    );
  const match = lines.find((line) => line !== target && key(line) === identity);
  const changed = { ...edited, lineId: newId ?? identity };
  return lines.flatMap((line) => {
    if (line === match) return [resize(line, count(line) + count(edited))];
    if (line !== target) return [line];
    const kept = split ? [resize(target, quantity - 1)] : [];
    return match ? kept : [...kept, changed];
  });
}

type StaffLine = {
  menuItemId: string;
  specialInstructions?: string;
  releaseState?: string;
  courseName?: string;
  packingIntent?: string;
  selectedModifiers?: { modifierGroupId: string; modifierOptionId: string }[];
};
export function staffLineKey(line: StaffLine) {
  return JSON.stringify([
    line.menuItemId,
    line.packingIntent ?? "DineIn",
    line.releaseState ?? "Fired",
    line.courseName ?? "",
    line.specialInstructions?.trim().toLowerCase() ?? "",
    (line.selectedModifiers ?? []).map((m) => [m.modifierGroupId, m.modifierOptionId]).sort(),
  ]);
}
