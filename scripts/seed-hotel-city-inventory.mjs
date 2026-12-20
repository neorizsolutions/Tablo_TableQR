import { randomUUID } from "node:crypto";

const API_BASE = "https://13-126-116-187.nip.io/api";
const ADMIN_EMAIL = "city@admin.com";
const ADMIN_PASS = "TestPass123!";

async function run() {
  console.log("=== 1. Authenticating as Hotel City Admin ===");
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASS }),
  });
  if (!loginRes.ok) {
    throw new Error(`Login failed (${loginRes.status}): ${await loginRes.text()}`);
  }
  const { token, user } = await loginRes.json();
  const restaurantId = user.restaurantId;
  console.log(`Authenticated! Restaurant ID: ${restaurantId} (${user.firstName} ${user.lastName})`);

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  console.log("\n=== 2. Checking Existing Ingredients ===");
  const existingIngsRes = await fetch(`${API_BASE}/restaurants/${restaurantId}/inventory/ingredients`, { headers });
  const existingIngs = await existingIngsRes.json();
  const ingMap = new Map();
  for (const ing of existingIngs || []) {
    ingMap.set(ing.name.toLowerCase().trim(), ing);
  }
  console.log(`Found ${ingMap.size} existing ingredients.`);

  // 26 Core Ingredients for Hotel City (Base units: 'g', 'ml', or 'pieces')
  const ingredientsToSeed = [
    { name: "Basmati Rice", baseUnit: "g", lowStockThreshold: 10000, initialStock: 50000, initialCost: 4500 }, // Rs. 90/kg (0.09/g)
    { name: "Dosa / Idli Batter", baseUnit: "g", lowStockThreshold: 5000, initialStock: 30000, initialCost: 1200 }, // Rs. 40/kg (0.04/g)
    { name: "Appam Batter", baseUnit: "g", lowStockThreshold: 4000, initialStock: 20000, initialCost: 900 }, // Rs. 45/kg (0.045/g)
    { name: "Wheat Atta", baseUnit: "g", lowStockThreshold: 8000, initialStock: 40000, initialCost: 1600 }, // Rs. 40/kg
    { name: "Maida Flour", baseUnit: "g", lowStockThreshold: 8000, initialStock: 35000, initialCost: 1400 }, // Rs. 40/kg
    { name: "Fresh Farm Chicken", baseUnit: "g", lowStockThreshold: 5000, initialStock: 25000, initialCost: 5500 }, // Rs. 220/kg
    { name: "Fresh Fish Fillet", baseUnit: "g", lowStockThreshold: 3000, initialStock: 15000, initialCost: 6000 }, // Rs. 400/kg
    { name: "Fresh Paneer", baseUnit: "g", lowStockThreshold: 3000, initialStock: 12000, initialCost: 4200 }, // Rs. 350/kg
    { name: "Farm Eggs", baseUnit: "pieces", lowStockThreshold: 20, initialStock: 120, initialCost: 840 }, // Rs. 7/pc
    { name: "Potatoes", baseUnit: "g", lowStockThreshold: 10000, initialStock: 40000, initialCost: 1200 }, // Rs. 30/kg
    { name: "Onions", baseUnit: "g", lowStockThreshold: 10000, initialStock: 50000, initialCost: 2000 }, // Rs. 40/kg
    { name: "Tomatoes", baseUnit: "g", lowStockThreshold: 6000, initialStock: 30000, initialCost: 1200 }, // Rs. 40/kg
    { name: "Mixed Vegetables", baseUnit: "g", lowStockThreshold: 5000, initialStock: 25000, initialCost: 1500 }, // Rs. 60/kg
    { name: "Coconut Milk", baseUnit: "ml", lowStockThreshold: 3000, initialStock: 15000, initialCost: 1500 }, // Rs. 100/L
    { name: "Cooking Oil & Ghee", baseUnit: "ml", lowStockThreshold: 6000, initialStock: 30000, initialCost: 4500 }, // Rs. 150/L
    { name: "Fresh Whole Milk", baseUnit: "ml", lowStockThreshold: 8000, initialStock: 40000, initialCost: 2400 }, // Rs. 60/L
    { name: "Fresh Curd / Yogurt", baseUnit: "g", lowStockThreshold: 3000, initialStock: 15000, initialCost: 1050 }, // Rs. 70/kg
    { name: "Tea Dust Powder", baseUnit: "g", lowStockThreshold: 2000, initialStock: 8000, initialCost: 2800 }, // Rs. 350/kg
    { name: "Filter Coffee Powder", baseUnit: "g", lowStockThreshold: 1500, initialStock: 6000, initialCost: 3000 }, // Rs. 500/kg
    { name: "Granulated Sugar", baseUnit: "g", lowStockThreshold: 5000, initialStock: 30000, initialCost: 1350 }, // Rs. 45/kg
    { name: "Fresh Lemons", baseUnit: "g", lowStockThreshold: 2000, initialStock: 10000, initialCost: 800 }, // Rs. 80/kg
    { name: "Alphonso Mango Pulp", baseUnit: "g", lowStockThreshold: 2000, initialStock: 12000, initialCost: 2400 }, // Rs. 200/kg
    { name: "Fresh Watermelon", baseUnit: "g", lowStockThreshold: 5000, initialStock: 30000, initialCost: 900 }, // Rs. 30/kg
    { name: "Chocolate Syrup & Cocoa", baseUnit: "g", lowStockThreshold: 1000, initialStock: 5000, initialCost: 1500 }, // Rs. 300/kg
    { name: "Ginger & Green Chillies", baseUnit: "g", lowStockThreshold: 2000, initialStock: 8000, initialCost: 960 }, // Rs. 120/kg
    { name: "Garam Masala & Whole Spices", baseUnit: "g", lowStockThreshold: 1000, initialStock: 6000, initialCost: 3600 }, // Rs. 600/kg
  ];

  console.log("\n=== 3. Creating Demo Ingredients ===");
  for (const item of ingredientsToSeed) {
    const key = item.name.toLowerCase().trim();
    if (ingMap.has(key)) {
      console.log(`- Ingredient already exists: ${item.name}`);
      continue;
    }
    const createPayload = {
      name: item.name,
      baseUnit: item.baseUnit,
      lowStockThreshold: item.lowStockThreshold,
      initialStock: item.initialStock,
      initialStockUnit: item.baseUnit,
      operationId: randomUUID(),
      initialCost: item.initialCost,
    };
    const res = await fetch(`${API_BASE}/restaurants/${restaurantId}/inventory/ingredients`, {
      method: "POST",
      headers,
      body: JSON.stringify(createPayload),
    });
    if (!res.ok) {
      console.error(`Failed to create ingredient ${item.name}: ${res.status} ${await res.text()}`);
    } else {
      const created = await res.json();
      ingMap.set(key, created);
      console.log(`+ Created ingredient: ${created.name} (${created.onHandQuantity} ${created.baseUnit}) [ID: ${created.id}]`);
    }
  }

  console.log(`\n=== 4. Fetching Current Dishes & Recipes ===`);
  const recipesRes = await fetch(`${API_BASE}/restaurants/${restaurantId}/inventory/recipes`, { headers });
  const allRecipes = await recipesRes.json();
  console.log(`Total dishes found: ${allRecipes.length}`);

  function getIngId(name) {
    const found = ingMap.get(name.toLowerCase().trim());
    if (!found) {
      throw new Error(`Ingredient not found in map: ${name}`);
    }
    return found.id;
  }

  // Recipe specs for each dish by name (Units in g, ml, or pieces)
  const recipeSpecs = {
    "Appam with Vegetable Stew": [
      { name: "Appam Batter", usableQuantity: 250, yieldPercent: 95 },
      { name: "Mixed Vegetables", usableQuantity: 150, yieldPercent: 90 },
      { name: "Coconut Milk", usableQuantity: 100, yieldPercent: 100 },
      { name: "Cooking Oil & Ghee", usableQuantity: 20, yieldPercent: 100 },
    ],
    "Idli Set": [
      { name: "Dosa / Idli Batter", usableQuantity: 200, yieldPercent: 95 },
      { name: "Cooking Oil & Ghee", usableQuantity: 10, yieldPercent: 100 },
    ],
    "Masala Dosa": [
      { name: "Dosa / Idli Batter", usableQuantity: 180, yieldPercent: 95 },
      { name: "Potatoes", usableQuantity: 120, yieldPercent: 90 },
      { name: "Onions", usableQuantity: 50, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 30, yieldPercent: 100 },
    ],
    "Plain Dosa": [
      { name: "Dosa / Idli Batter", usableQuantity: 180, yieldPercent: 95 },
      { name: "Cooking Oil & Ghee", usableQuantity: 25, yieldPercent: 100 },
    ],
    "Poori Masala": [
      { name: "Wheat Atta", usableQuantity: 150, yieldPercent: 95 },
      { name: "Potatoes", usableQuantity: 150, yieldPercent: 90 },
      { name: "Onions", usableQuantity: 50, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 40, yieldPercent: 90 },
    ],
    "Cold Coffee": [
      { name: "Fresh Whole Milk", usableQuantity: 250, yieldPercent: 100 },
      { name: "Filter Coffee Powder", usableQuantity: 20, yieldPercent: 100 },
      { name: "Granulated Sugar", usableQuantity: 25, yieldPercent: 100 },
      { name: "Chocolate Syrup & Cocoa", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Fresh Lime Juice": [
      { name: "Fresh Lemons", usableQuantity: 80, yieldPercent: 85 },
      { name: "Granulated Sugar", usableQuantity: 30, yieldPercent: 100 },
    ],
    "Mango Milkshake": [
      { name: "Alphonso Mango Pulp", usableQuantity: 120, yieldPercent: 100 },
      { name: "Fresh Whole Milk", usableQuantity: 200, yieldPercent: 100 },
      { name: "Granulated Sugar", usableQuantity: 20, yieldPercent: 100 },
    ],
    "Sweet Lassi": [
      { name: "Fresh Curd / Yogurt", usableQuantity: 200, yieldPercent: 100 },
      { name: "Granulated Sugar", usableQuantity: 35, yieldPercent: 100 },
    ],
    "Watermelon Juice": [
      { name: "Fresh Watermelon", usableQuantity: 350, yieldPercent: 80 },
      { name: "Granulated Sugar", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Butter Chicken with Naan": [
      { name: "Fresh Farm Chicken", usableQuantity: 250, yieldPercent: 90 },
      { name: "Maida Flour", usableQuantity: 150, yieldPercent: 95 },
      { name: "Tomatoes", usableQuantity: 150, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 40, yieldPercent: 100 },
      { name: "Garam Masala & Whole Spices", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Chapati with Vegetable Curry": [
      { name: "Wheat Atta", usableQuantity: 150, yieldPercent: 95 },
      { name: "Mixed Vegetables", usableQuantity: 150, yieldPercent: 90 },
      { name: "Onions", usableQuantity: 50, yieldPercent: 90 },
      { name: "Tomatoes", usableQuantity: 50, yieldPercent: 90 },
    ],
    "Egg Fried Rice": [
      { name: "Basmati Rice", usableQuantity: 180, yieldPercent: 95 },
      { name: "Farm Eggs", usableQuantity: 2, yieldPercent: 100 },
      { name: "Mixed Vegetables", usableQuantity: 50, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 30, yieldPercent: 100 },
    ],
    "Kerala Parotta with Chicken Curry": [
      { name: "Maida Flour", usableQuantity: 200, yieldPercent: 95 },
      { name: "Fresh Farm Chicken", usableQuantity: 200, yieldPercent: 90 },
      { name: "Onions", usableQuantity: 80, yieldPercent: 90 },
      { name: "Tomatoes", usableQuantity: 60, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 40, yieldPercent: 100 },
    ],
    "Paneer Butter Masala with Naan": [
      { name: "Fresh Paneer", usableQuantity: 180, yieldPercent: 95 },
      { name: "Maida Flour", usableQuantity: 150, yieldPercent: 95 },
      { name: "Tomatoes", usableQuantity: 150, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 40, yieldPercent: 100 },
      { name: "Garam Masala & Whole Spices", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Black Tea": [
      { name: "Tea Dust Powder", usableQuantity: 8, yieldPercent: 100 },
      { name: "Granulated Sugar", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Filter Coffee": [
      { name: "Filter Coffee Powder", usableQuantity: 15, yieldPercent: 100 },
      { name: "Fresh Whole Milk", usableQuantity: 120, yieldPercent: 100 },
      { name: "Granulated Sugar", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Ginger Tea": [
      { name: "Tea Dust Powder", usableQuantity: 10, yieldPercent: 100 },
      { name: "Fresh Whole Milk", usableQuantity: 100, yieldPercent: 100 },
      { name: "Ginger & Green Chillies", usableQuantity: 15, yieldPercent: 90 },
      { name: "Granulated Sugar", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Hot Chocolate": [
      { name: "Chocolate Syrup & Cocoa", usableQuantity: 30, yieldPercent: 100 },
      { name: "Fresh Whole Milk", usableQuantity: 200, yieldPercent: 100 },
      { name: "Granulated Sugar", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Milk Tea": [
      { name: "Tea Dust Powder", usableQuantity: 10, yieldPercent: 100 },
      { name: "Fresh Whole Milk", usableQuantity: 120, yieldPercent: 100 },
      { name: "Granulated Sugar", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Chicken Biryani": [
      { name: "Basmati Rice", usableQuantity: 250, yieldPercent: 95 },
      { name: "Fresh Farm Chicken", usableQuantity: 250, yieldPercent: 90 },
      { name: "Onions", usableQuantity: 100, yieldPercent: 90 },
      { name: "Fresh Curd / Yogurt", usableQuantity: 50, yieldPercent: 100 },
      { name: "Cooking Oil & Ghee", usableQuantity: 35, yieldPercent: 100 },
      { name: "Garam Masala & Whole Spices", usableQuantity: 20, yieldPercent: 100 },
    ],
    "Chicken Fried Rice": [
      { name: "Basmati Rice", usableQuantity: 200, yieldPercent: 95 },
      { name: "Fresh Farm Chicken", usableQuantity: 120, yieldPercent: 90 },
      { name: "Farm Eggs", usableQuantity: 1, yieldPercent: 100 },
      { name: "Mixed Vegetables", usableQuantity: 50, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 30, yieldPercent: 100 },
    ],
    "Fish Curry Meals": [
      { name: "Basmati Rice", usableQuantity: 250, yieldPercent: 95 },
      { name: "Fresh Fish Fillet", usableQuantity: 180, yieldPercent: 90 },
      { name: "Onions", usableQuantity: 60, yieldPercent: 90 },
      { name: "Tomatoes", usableQuantity: 60, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 30, yieldPercent: 100 },
    ],
    "Vegetable Biryani": [
      { name: "Basmati Rice", usableQuantity: 250, yieldPercent: 95 },
      { name: "Mixed Vegetables", usableQuantity: 150, yieldPercent: 90 },
      { name: "Onions", usableQuantity: 80, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 30, yieldPercent: 100 },
      { name: "Garam Masala & Whole Spices", usableQuantity: 15, yieldPercent: 100 },
    ],
    "Vegetarian Meals": [
      { name: "Basmati Rice", usableQuantity: 250, yieldPercent: 95 },
      { name: "Mixed Vegetables", usableQuantity: 150, yieldPercent: 90 },
      { name: "Potatoes", usableQuantity: 100, yieldPercent: 90 },
      { name: "Fresh Curd / Yogurt", usableQuantity: 50, yieldPercent: 100 },
    ],
    "Chicken Roll": [
      { name: "Maida Flour", usableQuantity: 120, yieldPercent: 95 },
      { name: "Fresh Farm Chicken", usableQuantity: 100, yieldPercent: 90 },
      { name: "Onions", usableQuantity: 40, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 20, yieldPercent: 100 },
    ],
    "French Fries": [
      { name: "Potatoes", usableQuantity: 220, yieldPercent: 85 },
      { name: "Cooking Oil & Ghee", usableQuantity: 40, yieldPercent: 80 },
    ],
    "Onion Pakoda": [
      { name: "Onions", usableQuantity: 150, yieldPercent: 90 },
      { name: "Ginger & Green Chillies", usableQuantity: 10, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 35, yieldPercent: 85 },
    ],
    "Vegetable Cutlet": [
      { name: "Potatoes", usableQuantity: 100, yieldPercent: 90 },
      { name: "Mixed Vegetables", usableQuantity: 80, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 25, yieldPercent: 85 },
    ],
    "Vegetable Samosa": [
      { name: "Maida Flour", usableQuantity: 60, yieldPercent: 95 },
      { name: "Potatoes", usableQuantity: 80, yieldPercent: 90 },
      { name: "Mixed Vegetables", usableQuantity: 40, yieldPercent: 90 },
      { name: "Cooking Oil & Ghee", usableQuantity: 25, yieldPercent: 85 },
    ],
  };

  console.log("\n=== 5. Configuring Recipes for All Dishes ===");
  let configuredCount = 0;
  for (const recipe of allRecipes) {
    const dishName = recipe.menuItemName;
    const spec = recipeSpecs[dishName];
    if (!spec) {
      console.warn(`No recipe spec defined for dish: ${dishName}`);
      continue;
    }

    const payload = {
      items: spec.map((item) => ({
        ingredientId: getIngId(item.name),
        usableQuantity: item.usableQuantity,
        yieldPercent: item.yieldPercent,
      })),
    };

    const res = await fetch(`${API_BASE}/restaurants/${restaurantId}/inventory/recipes/${recipe.menuItemId}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.error(`Failed to configure recipe for ${dishName}: ${res.status} ${await res.text()}`);
    } else {
      const updated = await res.json();
      configuredCount++;
      console.log(`[${configuredCount}/${allRecipes.length}] Configured: ${dishName} | Food Cost: Rs.${updated.totalCostPerServing.toFixed(2)} | Margin: ${updated.grossMarginPercent.toFixed(1)}%`);
    }
  }

  console.log(`\n=== 6. Verifying Menu Availability & Configured Status ===`);
  const [updatedRecipesRes, availabilityRes] = await Promise.all([
    fetch(`${API_BASE}/restaurants/${restaurantId}/inventory/recipes`, { headers }).then((r) => r.json()),
    fetch(`${API_BASE}/restaurants/${restaurantId}/inventory/menu-availability`, { headers }).then((r) => r.json()),
  ]);

  const configuredDishes = updatedRecipesRes.filter((r) => r.isConfigured);
  console.log(`\n========================================`);
  console.log(`SUCCESSFULLY CONFIGURED HOTEL CITY LIVE INVENTORY`);
  console.log(`- Total Dishes: ${updatedRecipesRes.length}`);
  console.log(`- Configured Dishes: ${configuredDishes.length}`);
  console.log(`- Unconfigured Dishes: ${updatedRecipesRes.length - configuredDishes.length}`);
  console.log(`- Active Availability Portions Tracked: ${availabilityRes.length}`);
  console.log(`========================================`);
}

run().catch((err) => {
  console.error("Error in inventory seeding:", err);
  process.exit(1);
});
