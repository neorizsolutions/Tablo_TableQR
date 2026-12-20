using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

// CustomerFeedback was present in the historical snapshot without a creating migration.
[DbContext(typeof(ApplicationDbContext))]
[Migration("20261215120000_AddRestaurantFeedbackStore")]
public class AddRestaurantFeedbackStore : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE "CustomerFeedbacks" (
            "Id" uuid NOT NULL PRIMARY KEY,
            "RestaurantId" uuid NOT NULL REFERENCES "Restaurants" ("Id") ON DELETE CASCADE,
            "BillId" uuid NULL, "OrderId" uuid NULL, "CustomerId" uuid NULL,
            "CustomerName" text NULL, "CustomerPhone" text NULL, "Channel" text NULL,
            "TableNumber" integer NULL,
            "OverallRating" integer NOT NULL, "FoodRating" integer NOT NULL,
            "ServiceRating" integer NOT NULL, "AmbianceRating" integer NOT NULL,
            "Comments" text NULL, "Status" text NOT NULL, "StaffNotes" text NULL,
            "CreatedAtUtc" timestamp with time zone NOT NULL
        );
        CREATE INDEX "IX_CustomerFeedbacks_RestaurantId" ON "CustomerFeedbacks" ("RestaurantId");
        CREATE INDEX "IX_CustomerFeedbacks_CustomerId" ON "CustomerFeedbacks" ("CustomerId");
        CREATE UNIQUE INDEX "IX_CustomerFeedbacks_QrBill" ON "CustomerFeedbacks" ("RestaurantId", "BillId")
            WHERE "Channel" = 'QrDineIn' AND "BillId" IS NOT NULL;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("Restaurant feedback contains customer records. Use a reviewed recovery plan rather than dropping it.");
}
