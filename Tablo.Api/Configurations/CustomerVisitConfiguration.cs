using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Tablo.Api.Entities;

namespace Tablo.Api.Configurations;

public class CustomerVisitConfiguration : IEntityTypeConfiguration<CustomerVisit>
{
    public void Configure(EntityTypeBuilder<CustomerVisit> b)
    {
        b.HasKey(v => v.Id);
        b.HasAlternateKey(v => new { v.RestaurantId, v.Id });
        b.Property(v => v.JoinCodeHash).HasMaxLength(64).IsRequired();
        b.HasIndex(v => new { v.RestaurantId, v.TableId });
        b.HasOne<RestaurantTable>().WithMany().HasForeignKey(v => new { v.RestaurantId, v.TableId })
            .HasPrincipalKey(t => new { t.RestaurantId, t.Id }).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<DiningGroup>().WithMany().HasForeignKey(v => new { v.RestaurantId, v.DiningGroupId })
            .HasPrincipalKey(g => new { g.RestaurantId, g.Id }).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CustomerVisitSessionConfiguration : IEntityTypeConfiguration<CustomerVisitSession>
{
    public void Configure(EntityTypeBuilder<CustomerVisitSession> b)
    {
        b.HasKey(s => s.Id);
        b.Property(s => s.TokenHash).HasMaxLength(64).IsRequired();
        b.HasIndex(s => s.TokenHash).IsUnique();
        b.HasOne<CustomerVisit>().WithMany().HasForeignKey(s => new { s.RestaurantId, s.VisitId })
            .HasPrincipalKey(v => new { v.RestaurantId, v.Id }).OnDelete(DeleteBehavior.Restrict);
    }
}
