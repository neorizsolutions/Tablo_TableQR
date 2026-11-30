import bruschetta from "@/assets/food-bruschetta.jpg";
import risotto from "@/assets/food-risotto.jpg";
import salmon from "@/assets/food-salmon.jpg";
import smoothie from "@/assets/food-smoothie.jpg";
import cake from "@/assets/food-cake.jpg";
import salad from "@/assets/food-salad.jpg";
import pizza from "@/assets/food-pizza.jpg";
import lemonade from "@/assets/food-lemonade.jpg";

const map: Record<string, string> = {
  "Tomato Basil Bruschetta": bruschetta,
  "Avocado Garden Bowl": salad,
  "Wild Mushroom Risotto": risotto,
  "Grilled Atlantic Salmon": salmon,
  "Margherita Wood-Fired Pizza": pizza,
  "Mint Lemonade": lemonade,
  "Garden Green Smoothie": smoothie,
  "Molten Chocolate Cake": cake,
};

export function imageFor(name?: string | null): string {
  if (!name) return salad;
  if (map[name]) return map[name];

  const lower = name.toLowerCase();

  // Beverages & Drinks
  if (
    lower.includes("tea") ||
    lower.includes("coffee") ||
    lower.includes("lemonade") ||
    lower.includes("soda") ||
    lower.includes("drink") ||
    lower.includes("cooler") ||
    lower.includes("beverage") ||
    lower.includes("mojito") ||
    lower.includes("chai")
  ) {
    return lemonade;
  }

  // Smoothies, shakes, juices
  if (
    lower.includes("smoothie") ||
    lower.includes("shake") ||
    lower.includes("juice") ||
    lower.includes("lassi")
  ) {
    return smoothie;
  }

  // Desserts & Sweets
  if (
    lower.includes("cake") ||
    lower.includes("dessert") ||
    lower.includes("sweet") ||
    lower.includes("brownie") ||
    lower.includes("ice cream") ||
    lower.includes("halwa") ||
    lower.includes("kheer") ||
    lower.includes("pudding") ||
    lower.includes("chocolate")
  ) {
    return cake;
  }

  // Pizza & Italian
  if (lower.includes("pizza") || lower.includes("pasta") || lower.includes("lasagna")) {
    return pizza;
  }

  // Seafood & Proteins
  if (
    lower.includes("salmon") ||
    lower.includes("fish") ||
    lower.includes("prawn") ||
    lower.includes("shrimp") ||
    lower.includes("crab") ||
    lower.includes("chicken") ||
    lower.includes("mutton") ||
    lower.includes("egg") ||
    lower.includes("meat")
  ) {
    return salmon;
  }

  // Starters, Snacks, Rolls, Cutlets, Fries, Samosas, Street Food
  if (
    lower.includes("bruschetta") ||
    lower.includes("roll") ||
    lower.includes("wrap") ||
    lower.includes("cutlet") ||
    lower.includes("samosa") ||
    lower.includes("pakoda") ||
    lower.includes("pakora") ||
    lower.includes("fries") ||
    lower.includes("snack") ||
    lower.includes("starter") ||
    lower.includes("burger") ||
    lower.includes("sandwich") ||
    lower.includes("finger") ||
    lower.includes("nugget") ||
    lower.includes("momo") ||
    lower.includes("chaat")
  ) {
    return bruschetta;
  }

  // Rice, Biryani, Dosa, Idli, South Indian / Indian Mains
  if (
    lower.includes("risotto") ||
    lower.includes("rice") ||
    lower.includes("biryani") ||
    lower.includes("pulao") ||
    lower.includes("dosa") ||
    lower.includes("idli") ||
    lower.includes("poori") ||
    lower.includes("puri") ||
    lower.includes("appam") ||
    lower.includes("vada") ||
    lower.includes("roti") ||
    lower.includes("naan") ||
    lower.includes("parotta") ||
    lower.includes("chapati") ||
    lower.includes("curry") ||
    lower.includes("masala") ||
    lower.includes("dal")
  ) {
    return risotto;
  }

  // Salads, Greens, Healthy
  if (
    lower.includes("salad") ||
    lower.includes("bowl") ||
    lower.includes("green") ||
    lower.includes("veg") ||
    lower.includes("soup")
  ) {
    return salad;
  }

  return salad;
}
