using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Tablo.Api.Entities;

namespace Tablo.Api.Configurations;

public class VisitRewardProgramConfiguration : IEntityTypeConfiguration<VisitRewardProgram>
{
    public void Configure(EntityTypeBuilder<VisitRewardProgram> b)
    {
        b.ToTable("VisitRewardPrograms", t => t.HasCheckConstraint("CK_VisitRewardPrograms_Item", "NOT \"Enabled\" OR \"MenuItemId\" IS NOT NULL"));
        b.HasKey(x => x.RestaurantId);
        b.HasOne<Restaurant>().WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<MenuItem>().WithMany().HasForeignKey(x => x.MenuItemId).OnDelete(DeleteBehavior.Restrict);
    }
}
public class VerifiedRewardVisitConfiguration : IEntityTypeConfiguration<VerifiedRewardVisit>
{
    public void Configure(EntityTypeBuilder<VerifiedRewardVisit> b)
    {
        b.ToTable("VerifiedRewardVisits");
        b.HasKey(x => x.Id);
        b.HasIndex(x => new { x.RestaurantId, x.CustomerId, x.BusinessDate }).IsUnique();
        b.HasIndex(x => new { x.RestaurantId, x.CustomerId, x.BillId }).IsUnique();
        b.HasOne<Restaurant>().WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<CustomerProfile>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<TableBill>().WithMany().HasForeignKey(x => x.BillId).OnDelete(DeleteBehavior.Restrict);
    }
}
public class VisitRewardConfiguration : IEntityTypeConfiguration<VisitReward>
{
    public void Configure(EntityTypeBuilder<VisitReward> b)
    {
        b.ToTable("VisitRewards", t => {
            t.HasCheckConstraint("CK_VisitRewards_Cycle", "\"Cycle\" > 0");
            t.HasCheckConstraint("CK_VisitRewards_Redemption", "(\"RedemptionBillId\" IS NULL AND \"RedemptionOrderItemId\" IS NULL AND \"OperationId\" IS NULL AND \"RedeemedAtUtc\" IS NULL AND \"RedeemedByEmployeeId\" IS NULL AND \"OriginalUnitPrice\" IS NULL AND \"OriginalItemName\" IS NULL) OR (\"RedemptionBillId\" IS NOT NULL AND \"RedemptionOrderItemId\" IS NOT NULL AND \"OperationId\" IS NOT NULL AND \"RedeemedAtUtc\" IS NOT NULL AND \"RedeemedByEmployeeId\" IS NOT NULL AND \"OriginalUnitPrice\" IS NOT NULL AND \"OriginalUnitPrice\" > 0 AND \"OriginalItemName\" IS NOT NULL)");
        });
        b.HasKey(x => x.Id);
        b.Property(x => x.ItemName).HasMaxLength(255);
        b.Property(x => x.OriginalItemName).HasMaxLength(255);
        b.Property(x => x.OriginalUnitPrice).HasPrecision(18, 2);
        b.HasIndex(x => new { x.RestaurantId, x.CustomerId, x.Cycle }).IsUnique();
        b.HasIndex(x => new { x.RestaurantId, x.OperationId }).IsUnique();
        b.HasIndex(x => x.RedemptionOrderItemId).IsUnique();
        b.HasIndex(x => x.RedemptionBillId).IsUnique();
        b.HasOne<Restaurant>().WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<CustomerProfile>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<MenuItem>().WithMany().HasForeignKey(x => x.MenuItemId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<TableBill>().WithMany().HasForeignKey(x => x.RedemptionBillId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<OrderItem>().WithMany().HasForeignKey(x => x.RedemptionOrderItemId).OnDelete(DeleteBehavior.Restrict);
    }
}
