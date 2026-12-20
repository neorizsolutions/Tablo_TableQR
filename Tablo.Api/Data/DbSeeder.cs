using System.Text.Json;
using Tablo.Api.Constants;
using Tablo.Api.Entities;

namespace Tablo.Api.Data
{
    public static class DbSeeder
    {
        public static void Seed(ApplicationDbContext context, bool seedDummyData)
        {
            bool rolesExist = false;
            try
            {
                rolesExist = context.Roles.Any();
            }
            catch (Exception ex)
            {
                throw new InvalidOperationException("Database schema is missing or invalid. Please ensure all migrations are applied before starting the API.", ex);
            }

            // Add operational roles before the existing-database early return.
            if (!context.Roles.Any(r => r.Name == "Cashier"))
            {
                context.Roles.Add(new Role { Id = Guid.NewGuid(), Name = "Cashier", Description = "Billing and settlement" });
                context.SaveChanges();
            }
            EnsurePlansAndSubscriptions(context);
            EnsureSaaSOperatorsAndSettings(context);

            if (rolesExist)
            {
                // Roles exist, check if we need to migrate passwords
                var existingRestaurant = context.Restaurants.FirstOrDefault();
                if (existingRestaurant != null)
                {
                    Console.WriteLine($"[INFO] RestaurantId: {existingRestaurant.Id}");
                }
                
                if (seedDummyData)
                {
                    // Quick fix to ensure Table 11-20 exist for testing
                    var existingRestaurantToFix = context.Restaurants.FirstOrDefault();
                    if (existingRestaurantToFix != null)
                    {
                        var existingTables = context.RestaurantTables.Where(t => t.RestaurantId == existingRestaurantToFix.Id).Select(t => t.TableNumber).ToList();
                        for (int i = 11; i <= 20; i++)
                        {
                            if (!existingTables.Contains(i))
                            {
                                context.RestaurantTables.Add(new RestaurantTable
                                {
                                    Id = Guid.NewGuid(),
                                    RestaurantId = existingRestaurantToFix.Id,
                                    TableNumber = i,
                                    QRToken = Guid.NewGuid().ToString("N")
                                });
                            }
                        }
                        context.SaveChanges();
                    }
                }

                // Migrate passwords if they are plain text (not starting with $2a$ or $2b$ or $2y$)
                var employees = context.Employees.ToList();
                bool passwordsUpdated = false;
                foreach(var emp in employees)
                {
                    if (!emp.PasswordHash.StartsWith("$2"))
                    {
                        emp.PasswordHash = BCrypt.Net.BCrypt.HashPassword("password123");
                        passwordsUpdated = true;
                    }
                }
                if (passwordsUpdated)
                {
                    context.SaveChanges();
                    Console.WriteLine("[INFO] Passwords migrated to BCrypt.");
                }
                
                return; // DB has been seeded
            }

            // 1. Roles (Always seeded)
            var adminRole = new Role { Id = Guid.NewGuid(), Name = "Admin", Description = "Administrator" };
            var kitchenRole = new Role { Id = Guid.NewGuid(), Name = "Kitchen", Description = "Kitchen Staff" };
            var waiterRole = new Role { Id = Guid.NewGuid(), Name = "Waiter", Description = "Waiter Staff" };
            context.Roles.AddRange(adminRole, kitchenRole, waiterRole);
            context.SaveChanges();

            if (!seedDummyData)
            {
                Console.WriteLine("[INFO] SeedDummyData is false. Only roles created. Skipping demo data.");
                return;
            }

            // 2. Restaurant
            var restaurant = new Restaurant
            {
                Id = Guid.NewGuid(),
                Name = "Tablo Demo Restaurant",
                Description = "A wonderful place to eat.",
                Address = "123 Main St, Food City",
                ContactEmail = "contact@tablodemo.com",
                ContactPhone = "555-0199"
            };
            context.Restaurants.Add(restaurant);

            // 3. Employees
            var adminUser = new Employee
            {
                Id = Guid.NewGuid(),
                RestaurantId = restaurant.Id,
                RoleId = adminRole.Id,
                FirstName = "Admin",
                LastName = "User",
                Email = "admin@tablodemo.com",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("password123")
            };
            var kitchenUser = new Employee
            {
                Id = Guid.NewGuid(),
                RestaurantId = restaurant.Id,
                RoleId = kitchenRole.Id,
                FirstName = "Chef",
                LastName = "Gordon",
                Email = "kitchen@tablodemo.com",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("password123")
            };
            var waiterUser = new Employee
            {
                Id = Guid.NewGuid(),
                RestaurantId = restaurant.Id,
                RoleId = waiterRole.Id,
                FirstName = "John",
                LastName = "Doe",
                Email = "waiter@tablodemo.com",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("password123")
            };
            context.Employees.AddRange(adminUser, kitchenUser, waiterUser);

            // 4. Tables
            for (int i = 1; i <= 10; i++)
            {
                context.RestaurantTables.Add(new RestaurantTable
                {
                    Id = Guid.NewGuid(),
                    RestaurantId = restaurant.Id,
                    TableNumber = i,
                    QRToken = Guid.NewGuid().ToString("N")
                });
            }

            // 5. Categories
            var starters = new Category { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, Name = "Starters", DisplayOrder = 1 };
            var mains = new Category { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, Name = "Main Course", DisplayOrder = 2 };
            var desserts = new Category { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, Name = "Desserts", DisplayOrder = 3 };
            var beverages = new Category { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, Name = "Beverages", DisplayOrder = 4 };
            context.Categories.AddRange(starters, mains, desserts, beverages);

            // 6. Menu Items (20 items)
            var menuItems = new List<MenuItem>
            {
                // Starters
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = starters.Id, Name = "Garlic Bread", Description = "Toasted bread with garlic butter", Price = 4.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = starters.Id, Name = "Bruschetta", Description = "Grilled bread with tomatoes and basil", Price = 6.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = starters.Id, Name = "Calamari", Description = "Fried squid with marinara sauce", Price = 8.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = starters.Id, Name = "Mozzarella Sticks", Description = "Fried cheese sticks", Price = 5.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = starters.Id, Name = "Stuffed Mushrooms", Description = "Mushrooms stuffed with cheese and herbs", Price = 7.99m, IsAvailable = true },
                
                // Mains
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = mains.Id, Name = "Grilled Salmon", Description = "Fresh salmon with asparagus", Price = 18.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = mains.Id, Name = "Ribeye Steak", Description = "12oz ribeye with mashed potatoes", Price = 24.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = mains.Id, Name = "Chicken Parmesan", Description = "Breaded chicken with pasta", Price = 16.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = mains.Id, Name = "Margherita Pizza", Description = "Classic cheese and tomato pizza", Price = 12.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = mains.Id, Name = "Pasta Carbonara", Description = "Creamy pasta with pancetta", Price = 14.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = mains.Id, Name = "Beef Burger", Description = "Classic burger with fries", Price = 13.99m, IsAvailable = true },
                
                // Desserts
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = desserts.Id, Name = "Tiramisu", Description = "Coffee-flavored Italian dessert", Price = 6.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = desserts.Id, Name = "Cheesecake", Description = "New York style cheesecake", Price = 7.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = desserts.Id, Name = "Chocolate Lava Cake", Description = "Warm chocolate cake", Price = 8.99m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = desserts.Id, Name = "Ice Cream Sundae", Description = "Vanilla ice cream with chocolate syrup", Price = 5.99m, IsAvailable = true },
                
                // Beverages
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = beverages.Id, Name = "Coca Cola", Description = "Chilled soda", Price = 2.50m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = beverages.Id, Name = "Lemonade", Description = "Freshly squeezed", Price = 3.50m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = beverages.Id, Name = "Iced Tea", Description = "Sweetened or unsweetened", Price = 2.50m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = beverages.Id, Name = "Espresso", Description = "Strong Italian coffee", Price = 3.00m, IsAvailable = true },
                new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = beverages.Id, Name = "Craft Beer", Description = "Local IPA", Price = 6.00m, IsAvailable = true }
            };
            
            context.MenuItems.AddRange(menuItems);

            context.SaveChanges();
            Console.WriteLine("Database seeded successfully with 1 restaurant, 3 roles, 3 employees, 10 tables, 4 categories, and 20 menu items.");

            EnsurePlansAndSubscriptions(context);
            EnsureSaaSOperatorsAndSettings(context);
        }

        public static void EnsurePlansAndSubscriptions(ApplicationDbContext context)
        {
            bool changesMade = false;

            // 1. Seed Plans if not present
            if (!context.Plans.Any())
            {
                var basicPlan = new Plan
                {
                    Id = Guid.Parse("11111111-1111-1111-1111-111111111111"),
                    Code = "basic",
                    Name = "Basic Plan",
                    Description = "QR menu and ordering, kitchen display, standard billing, and basic sales reports.",
                    MonthlyPriceInr = 999m,
                    MaxOutlets = 1,
                    MaxTables = 15,
                    MaxKitchenStations = 1,
                    FeaturesJson = JsonSerializer.Serialize(Capabilities.BasicDefaults),
                    DisplayOrder = 1,
                    IsActive = true,
                    CreatedAtUtc = DateTime.UtcNow,
                    UpdatedAtUtc = DateTime.UtcNow
                };

                var plusPlan = new Plan
                {
                    Id = Guid.Parse("22222222-2222-2222-2222-222222222222"),
                    Code = "plus",
                    Name = "Plus Plan",
                    Description = "Basic features plus staff ordering, dining groups, split bills, mixed payments, table transfers, and advanced payment reports.",
                    MonthlyPriceInr = 2499m,
                    MaxOutlets = 3,
                    MaxTables = 40,
                    MaxKitchenStations = 2,
                    FeaturesJson = JsonSerializer.Serialize(Capabilities.PlusDefaults),
                    DisplayOrder = 2,
                    IsActive = true,
                    CreatedAtUtc = DateTime.UtcNow,
                    UpdatedAtUtc = DateTime.UtcNow
                };

                var premiumPlan = new Plan
                {
                    Id = Guid.Parse("33333333-3333-3333-3333-333333333333"),
                    Code = "premium",
                    Name = "Premium Plan",
                    Description = "Plus features plus inventory, recipe costing, stocktakes, purchasing, batch and expiry tracking, advanced stock and profit reports, and outlet stock transfers.",
                    MonthlyPriceInr = 4999m,
                    MaxOutlets = 10,
                    MaxTables = 100,
                    MaxKitchenStations = 5,
                    FeaturesJson = JsonSerializer.Serialize(Capabilities.PremiumDefaults),
                    DisplayOrder = 3,
                    IsActive = true,
                    CreatedAtUtc = DateTime.UtcNow,
                    UpdatedAtUtc = DateTime.UtcNow
                };

                context.Plans.AddRange(basicPlan, plusPlan, premiumPlan);
                context.SaveChanges();
                changesMade = true;
            }

            // 2. Ensure each restaurant has an active subscription (backfill with Premium to preserve existing access)
            var premium = context.Plans.FirstOrDefault(p => p.Code == "premium");
            if (premium != null)
            {
                var restaurants = context.Restaurants.ToList();
                foreach (var rest in restaurants)
                {
                    var sub = context.Subscriptions.FirstOrDefault(s => s.RestaurantId == rest.Id);
                    if (sub == null)
                    {
                        var newSub = new Subscription
                        {
                            Id = Guid.NewGuid(),
                            RestaurantId = rest.Id,
                            PlanId = premium.Id,
                            Status = SubscriptionStatus.Active,
                            StartDateUtc = DateTime.UtcNow.AddMonths(-1),
                            EndDateUtc = DateTime.UtcNow.AddYears(1),
                            AutoRenew = true,
                            Notes = "Initial provision / Migration backfill to preserve all existing capabilities."
                        };
                        context.Subscriptions.Add(newSub);

                        context.SubscriptionAuditLogs.Add(new SubscriptionAuditLog
                        {
                            Id = Guid.NewGuid(),
                            RestaurantId = rest.Id,
                            SubscriptionId = newSub.Id,
                            ActorEmail = "system@tablo.local",
                            Action = "Created",
                            ToPlanId = premium.Id,
                            ToStatus = SubscriptionStatus.Active,
                            Reason = "Automatic backfill to preserve full restaurant capabilities on subscription rollout.",
                            TimestampUtc = DateTime.UtcNow
                        });
                        changesMade = true;
                    }
                }

                if (changesMade)
                {
                    context.SaveChanges();
                }
            }
        }

        private static void EnsureSaaSOperatorsAndSettings(ApplicationDbContext context)
        {
            bool changed = false;

            if (!context.PlatformOperators.Any(o => o.Email == "support@tablopos.com"))
            {
                context.PlatformOperators.Add(new PlatformOperator
                {
                    Id = Guid.NewGuid(),
                    Username = "support@tablopos.com",
                    Email = "support@tablopos.com",
                    DisplayName = "Tablo Support Desk",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("NeoRizVSHomeTB"),
                    OperatorRole = "SupportAgent",
                    IsActive = true,
                    CreatedAtUtc = DateTime.UtcNow
                });
                changed = true;
            }

            if (!context.PlatformSettings.Any())
            {
                context.PlatformSettings.Add(new PlatformSetting
                {
                    Id = Guid.NewGuid(),
                    MaintenanceMode = false,
                    MaintenanceMessage = "Tablo is undergoing scheduled maintenance. Please check back shortly.",
                    DefaultTrialDays = 14,
                    AllowSelfSignup = true,
                    GlobalEnableMarketplace = true,
                    GlobalEnableWhatsapp = true,
                    UpdatedByEmail = "system@tablo.local",
                    UpdatedAtUtc = DateTime.UtcNow
                });
                changed = true;
            }

            if (changed)
            {
                context.SaveChanges();
            }
        }
    }
}
