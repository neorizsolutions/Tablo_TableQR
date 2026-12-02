using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Tablo.Api.Entities;

namespace Tablo.Api.Configurations;

public class OrderStatusAuditLogConfiguration : IEntityTypeConfiguration<OrderStatusAuditLog>
{
    public void Configure(EntityTypeBuilder<OrderStatusAuditLog> builder)
    {
        builder.ToTable("OrderStatusAuditLogs");
        builder.HasKey(x => x.Id);
        builder.HasIndex(x => new { x.RestaurantId, x.OrderId, x.ChangedAtUtc });
        builder.HasOne(x => x.Order)
            .WithMany()
            .HasForeignKey(x => x.OrderId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
