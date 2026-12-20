using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214020000_AddBillingProfiles")]
public class AddBillingProfiles : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Null preserves the original calculation for every existing restaurant and bill.
        migrationBuilder.Sql("""
            ALTER TABLE "RestaurantSettings" ADD COLUMN "BillingProfileJson" text NULL;
            ALTER TABLE "TableBills" ADD COLUMN "BillingProfileSnapshot" text NULL;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn("BillingProfileSnapshot", "TableBills");
        migrationBuilder.DropColumn("BillingProfileJson", "RestaurantSettings");
    }
}
