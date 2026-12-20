using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261215150000_AddCustomerDirectoryStorage")]
public class AddCustomerDirectoryStorage : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE "Customers" (
            "Id" uuid NOT NULL PRIMARY KEY,
            "RestaurantId" uuid NOT NULL REFERENCES "Restaurants" ("Id") ON DELETE CASCADE,
            "Phone" text NOT NULL,
            "Name" text NOT NULL,
            "Email" text,
            "Notes" text,
            "Tags" text,
            "LoyaltyPointsBalance" integer NOT NULL,
            "TotalSpend" numeric NOT NULL,
            "TotalVisits" integer NOT NULL,
            "FirstVisitUtc" timestamp with time zone NOT NULL,
            "LastVisitUtc" timestamp with time zone NOT NULL,
            "ConsentGiven" boolean NOT NULL,
            "CreatedAtUtc" timestamp with time zone NOT NULL,
            "UpdatedAtUtc" timestamp with time zone
        );
        CREATE INDEX "IX_Customers_RestaurantId" ON "Customers" ("RestaurantId");
        CREATE UNIQUE INDEX "IX_Customers_RestaurantId_Phone" ON "Customers" ("RestaurantId", "Phone");
        CREATE TABLE "LoyaltyLedgerEntries" (
            "Id" uuid NOT NULL PRIMARY KEY,
            "RestaurantId" uuid NOT NULL REFERENCES "Restaurants" ("Id") ON DELETE CASCADE,
            "CustomerId" uuid NOT NULL REFERENCES "Customers" ("Id") ON DELETE CASCADE,
            "BillId" uuid,
            "OrderId" uuid,
            "TransactionType" text NOT NULL,
            "Points" integer NOT NULL,
            "BalanceAfter" integer NOT NULL,
            "EligibleSalesAmount" numeric NOT NULL,
            "IdempotencyKey" text NOT NULL,
            "Description" text NOT NULL,
            "ActorEmployeeId" uuid,
            "CreatedAtUtc" timestamp with time zone NOT NULL
        );
        CREATE INDEX "IX_LoyaltyLedgerEntries_CustomerId" ON "LoyaltyLedgerEntries" ("CustomerId");
        CREATE INDEX "IX_LoyaltyLedgerEntries_RestaurantId" ON "LoyaltyLedgerEntries" ("RestaurantId");
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("Customer records must be preserved. Use a reviewed recovery plan.");
}
