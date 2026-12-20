using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214050000_AddWaiterRatings")]
public class AddWaiterRatings : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            CREATE TABLE "WaiterRatings" (
                "OrderId" uuid PRIMARY KEY,
                "RestaurantId" uuid NOT NULL,
                "WaiterId" uuid NOT NULL,
                "WaiterName" character varying(201) NOT NULL,
                "Stars" integer NOT NULL CONSTRAINT "CK_WaiterRatings_Stars" CHECK ("Stars" BETWEEN 1 AND 5),
                "Comment" character varying(500),
                "RatedAtUtc" timestamp with time zone NOT NULL
            );
            CREATE INDEX "IX_WaiterRatings_RestaurantId_RatedAtUtc" ON "WaiterRatings" ("RestaurantId", "RatedAtUtc");
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropTable("WaiterRatings");
}
