using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214060000_AddCancellationReview")]
public class AddCancellationReview : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE "RestaurantSettings" ADD COLUMN "CancellationReviewEnabled" boolean NULL;
            ALTER TABLE "Orders"
                ADD COLUMN "CancellationReview" boolean NULL,
                ADD COLUMN "CancellationRequestId" uuid NULL,
                ADD COLUMN "CustomerCancellation" boolean NULL,
                ADD COLUMN "CancellationReason" character varying(400) NULL;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn("CancellationReviewEnabled", "RestaurantSettings");
        migrationBuilder.DropColumn("CancellationReview", "Orders");
        migrationBuilder.DropColumn("CancellationRequestId", "Orders");
        migrationBuilder.DropColumn("CustomerCancellation", "Orders");
        migrationBuilder.DropColumn("CancellationReason", "Orders");
    }
}
