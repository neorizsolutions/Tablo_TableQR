using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;

namespace Tablo.Api.Services;

public record VerifyRewardVisitRequest(Guid CustomerId, Guid BillId, bool ConfirmedPresent);
public record RedeemVisitRewardRequest(Guid BillId, Guid OrderItemId, Guid OperationId, string ExpectedRevision);

public class VisitRewardsService(ApplicationDbContext db, TimeProvider? clock = null)
{
    private DateTime Now => (clock ?? TimeProvider.System).GetUtcNow().UtcDateTime;

    private async Task LockCustomer(Guid tenant, Guid customer)
    {
        if (db.Database.IsRelational())
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM \"Customers\" WHERE \"RestaurantId\" = {tenant} AND \"Id\" = {customer} FOR UPDATE");
    }

    private async Task<CustomerProfile> Customer(Guid tenant, Guid id)
    {
        var customer = await db.Customers.SingleOrDefaultAsync(c => c.RestaurantId == tenant && c.Id == id)
            ?? throw new KeyNotFoundException("Customer not found.");
        if (!customer.ConsentGiven) throw new ServiceConflictException("The customer must agree to join visit rewards.");
        return customer;
    }

    public async Task<MenuItem> RequireRewardRecipe(Guid tenant, Guid menuId)
    {
        var menu = await db.MenuItems.SingleOrDefaultAsync(m => m.RestaurantId == tenant && m.Id == menuId && !m.IsDeleted && m.IsAvailable)
            ?? throw new ArgumentException("Choose an available reward menu item.");
        var recipe = await db.RecipeItems.Include(r => r.Ingredient).Where(r => r.RestaurantId == tenant && r.MenuItemId == menuId).ToListAsync();
        if (recipe.Count == 0 || recipe.Any(r => r.UsableQuantity <= 0 || r.YieldPercent <= 0 || r.YieldPercent > 100 ||
            r.Ingredient.RestaurantId != tenant || !r.Ingredient.IsActive || r.Ingredient.CurrentAverageCost <= 0))
            throw new ServiceConflictException("Configure a complete recipe with active ingredients and positive costs before offering this item as a reward.");
        return menu;
    }

    public async Task Configure(Guid tenant, Guid actor, bool enabled, Guid? menuId)
    {
        await BillingService.RequireActorAsync(db, tenant, actor);
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        if (db.Database.IsRelational())
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM \"Restaurants\" WHERE \"Id\" = {tenant} FOR UPDATE");
        if (enabled) await RequireRewardRecipe(tenant, menuId ?? throw new ArgumentException("Choose a free item."));
        var program = await db.VisitRewardPrograms.SingleOrDefaultAsync(p => p.RestaurantId == tenant);
        if (program == null) { program = new() { RestaurantId = tenant }; db.VisitRewardPrograms.Add(program); }
        program.Enabled = enabled;
        // Disabling preserves the last valid selection, and all earned rewards.
        if (enabled) program.MenuItemId = menuId;
        program.UpdatedByEmployeeId = actor; program.UpdatedAtUtc = Now;
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
    }

    public async Task<object> Verify(Guid tenant, Guid actor, VerifyRewardVisitRequest request)
    {
        await BillingService.RequireActorAsync(db, tenant, actor);
        if (!request.ConfirmedPresent) throw new ArgumentException("Confirm that this customer was present for this paid visit.");
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockBillAsync(db, tenant, request.BillId);
        await LockCustomer(tenant, request.CustomerId);
        var customer = await Customer(tenant, request.CustomerId);
        var bill = await db.TableBills.SingleOrDefaultAsync(b => b.RestaurantId == tenant && b.Id == request.BillId)
            ?? throw new KeyNotFoundException("Bill not found.");
        var program = await db.VisitRewardPrograms.AsNoTracking().SingleOrDefaultAsync(p => p.RestaurantId == tenant && p.Enabled)
            ?? throw new ServiceConflictException("Visit rewards are disabled.");
        if (bill.SettledAtUtc == null || bill.SettledAtUtc > Now || bill.SettledAtUtc < Now.AddHours(-24) ||
            bill.TotalAmount <= 0 || bill.SplitAtUtc != null || bill.ParentBillId != null || bill.OrderChannel != "DineIn")
            throw new ServiceConflictException("Use an unsplit, paid dine-in bill settled within the last 24 hours. Free-only bills do not earn visits.");
        var day = DateOnly.FromDateTime(bill.SettledAtUtc.Value.AddMinutes(330));
        // Customer lock serializes concurrent awards; unique constraints are the final guard.
        var existing = await db.VerifiedRewardVisits.AsNoTracking().AnyAsync(v => v.RestaurantId == tenant && v.CustomerId == customer.Id && (v.BusinessDate == day || v.BillId == bill.Id));
        if (existing) return new { alreadyVerified = true, message = "This customer already has a stamp for that business day or bill." };
        var count = await db.VerifiedRewardVisits.CountAsync(v => v.RestaurantId == tenant && v.CustomerId == customer.Id) + 1;
        MenuItem? item = count % 5 == 0 ? await RequireRewardRecipe(tenant, program.MenuItemId!.Value) : null;
        db.VerifiedRewardVisits.Add(new() { RestaurantId = tenant, CustomerId = customer.Id, BillId = bill.Id, BusinessDate = day, VerifiedByEmployeeId = actor, VerifiedAtUtc = Now });
        if (item != null) db.VisitRewards.Add(new() { RestaurantId = tenant, CustomerId = customer.Id, Cycle = count / 5, MenuItemId = item.Id, ItemName = item.Name, CreatedAtUtc = Now });
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        return new { alreadyVerified = false, stamps = count % 5, rewardUnlocked = item != null };
    }

    public async Task<object> Redeem(Guid tenant, Guid actor, Guid rewardId, RedeemVisitRewardRequest request)
    {
        await BillingService.RequireActorAsync(db, tenant, actor);
        if (request.OperationId == Guid.Empty || string.IsNullOrWhiteSpace(request.ExpectedRevision)) throw new ArgumentException("Review the bill and supply an operation ID.");
        var meta = await db.TableBills.AsNoTracking().Where(b => b.Id == request.BillId && b.RestaurantId == tenant).Select(b => new { b.TableId }).SingleOrDefaultAsync()
            ?? throw new KeyNotFoundException("Bill not found.");
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, tenant, meta.TableId);
        await TableOrderTransaction.LockBillAsync(db, tenant, request.BillId);
        var rewardCustomer = await db.VisitRewards.AsNoTracking().Where(r => r.RestaurantId == tenant && r.Id == rewardId).Select(r => (Guid?)r.CustomerId).SingleOrDefaultAsync()
            ?? throw new KeyNotFoundException("Reward not found.");
        await LockCustomer(tenant, rewardCustomer);
        await Customer(tenant, rewardCustomer);
        var reward = await db.VisitRewards.SingleAsync(r => r.RestaurantId == tenant && r.Id == rewardId);
        if (reward.OperationId.HasValue)
        {
            if (reward.OperationId != request.OperationId || reward.RedemptionBillId != request.BillId || reward.RedemptionOrderItemId != request.OrderItemId)
                throw new ServiceConflictException("This reward has already been applied.");
            return new { reward.Id, alreadyApplied = true };
        }
        if (await db.VisitRewards.AnyAsync(r => r.RestaurantId == tenant && (r.OperationId == request.OperationId || r.RedemptionBillId == request.BillId)))
            throw new ServiceConflictException("One reward is allowed per bill, with a unique operation ID.");
        var bill = await db.TableBills.Include(b => b.Orders).ThenInclude(o => o.OrderItems).SingleAsync(b => b.RestaurantId == tenant && b.Id == request.BillId);
        if (bill.TableId != meta.TableId || bill.SettledAtUtc != null || bill.SplitAtUtc != null || bill.ParentBillId != null || bill.PaymentRevision != null || bill.OrderChannel != "DineIn" ||
            await db.BillPayments.AnyAsync(p => p.RestaurantId == tenant && p.TableBillId == bill.Id))
            throw new ServiceConflictException("Rewards require an unpaid, unsplit dine-in bill before payments begin.");
        if (bill.CreatedAtUtc <= reward.CreatedAtUtc) throw new ServiceConflictException("Use your reward on a later visit, after it was earned.");
        var review = BillingService.Project(bill);
        if (!review.CanSettle || review.Revision != request.ExpectedRevision) throw new ServiceConflictException("Serve all food and review the latest bill before applying a reward.");
        var order = bill.Orders.SingleOrDefault(o => o.OrderItems.Any(i => i.Id == request.OrderItemId));
        var line = order?.OrderItems.Single(i => i.Id == request.OrderItemId);
        if (order == null || line == null || order.RestaurantId != tenant || order.Status != "Served" || order.OrderChannel != "DineIn" ||
            order.Discount != 0 || order.PackagingCharge != 0 || order.IsScheduled ||
            line.MenuItemId != reward.MenuItemId || line.Quantity != 1 || line.CancelledQuantity != 0 || line.IsCancelled || line.IsRefill || line.UnitPrice <= 0 ||
            (!string.IsNullOrWhiteSpace(line.ModifiersJson) && line.ModifiersJson != "[]") || line.PackagingFeeApplied != 0)
            throw new ServiceConflictException("Choose one served, unmodified reward item on its own quantity-one line, without other order discounts or packaging.");
        await RequireRewardRecipe(tenant, reward.MenuItemId);
        var profile = BillingProfile.Read(bill.BillingProfileSnapshot);
        var before = profile.CalculateLines(order.OrderItems, FoodChannel.DineIn);
        if (before.Net != order.Subtotal || before.Tax != order.Tax || order.TotalAmount != order.Subtotal + order.Tax)
            throw new ServiceConflictException("This order's pricing cannot safely be adjusted. Keep the reward for another bill.");
        reward.RedemptionBillId = bill.Id; reward.RedemptionOrderItemId = line.Id; reward.OperationId = request.OperationId;
        reward.RedeemedByEmployeeId = actor; reward.RedeemedAtUtc = Now;
        reward.OriginalUnitPrice = line.UnitPrice; reward.OriginalItemName = line.ItemNameSnapshot;
        line.UnitPrice = 0;
        line.ItemNameSnapshot = $"{reward.ItemName[..Math.Min(180, reward.ItemName.Length)]} (Visit reward - free)";
        var after = profile.CalculateLines(order.OrderItems, FoodChannel.DineIn);
        order.Subtotal = after.Net; order.Tax = after.Tax; order.TotalAmount = after.Net + after.Tax; order.UpdatedAt = Now;
        // No stock movement here. Normal, idempotent bill settlement consumes the free item's recipe exactly once.
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        return new { reward.Id, alreadyApplied = false, bill = BillingService.Project(bill) };
    }
}
