using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261218180000_AddVisitRewards")]
public class AddVisitRewards : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE "VisitRewardPrograms" (
            "RestaurantId" uuid NOT NULL,
            "Enabled" boolean NOT NULL,
            "MenuItemId" uuid,
            "UpdatedByEmployeeId" uuid NOT NULL,
            "UpdatedAtUtc" timestamp with time zone NOT NULL,
            CONSTRAINT "PK_VisitRewardPrograms" PRIMARY KEY ("RestaurantId"),
            CONSTRAINT "FK_VisitRewardPrograms_Restaurants_RestaurantId" FOREIGN KEY ("RestaurantId") REFERENCES "Restaurants" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "FK_VisitRewardPrograms_MenuItems_MenuItemId" FOREIGN KEY ("MenuItemId") REFERENCES "MenuItems" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "CK_VisitRewardPrograms_Item" CHECK (NOT "Enabled" OR "MenuItemId" IS NOT NULL)
        );
        CREATE INDEX "IX_VisitRewardPrograms_MenuItemId" ON "VisitRewardPrograms" ("MenuItemId");
        CREATE TABLE "VerifiedRewardVisits" (
            "Id" uuid NOT NULL,
            "RestaurantId" uuid NOT NULL,
            "CustomerId" uuid NOT NULL,
            "BillId" uuid NOT NULL,
            "BusinessDate" date NOT NULL,
            "VerifiedByEmployeeId" uuid NOT NULL,
            "VerifiedAtUtc" timestamp with time zone NOT NULL,
            CONSTRAINT "PK_VerifiedRewardVisits" PRIMARY KEY ("Id"),
            CONSTRAINT "FK_VerifiedRewardVisits_Restaurants_RestaurantId" FOREIGN KEY ("RestaurantId") REFERENCES "Restaurants" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "FK_VerifiedRewardVisits_Customers_CustomerId" FOREIGN KEY ("CustomerId") REFERENCES "Customers" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "FK_VerifiedRewardVisits_TableBills_BillId" FOREIGN KEY ("BillId") REFERENCES "TableBills" ("Id") ON DELETE RESTRICT
        );
        CREATE UNIQUE INDEX "IX_VerifiedRewardVisits_RestaurantId_CustomerId_BusinessDate" ON "VerifiedRewardVisits" ("RestaurantId", "CustomerId", "BusinessDate");
        CREATE UNIQUE INDEX "IX_VerifiedRewardVisits_RestaurantId_CustomerId_BillId" ON "VerifiedRewardVisits" ("RestaurantId", "CustomerId", "BillId");
        CREATE INDEX "IX_VerifiedRewardVisits_CustomerId" ON "VerifiedRewardVisits" ("CustomerId");
        CREATE INDEX "IX_VerifiedRewardVisits_BillId" ON "VerifiedRewardVisits" ("BillId");
        CREATE TABLE "VisitRewards" (
            "Id" uuid NOT NULL,
            "RestaurantId" uuid NOT NULL,
            "CustomerId" uuid NOT NULL,
            "Cycle" integer NOT NULL,
            "MenuItemId" uuid NOT NULL,
            "ItemName" character varying(255) NOT NULL,
            "CreatedAtUtc" timestamp with time zone NOT NULL,
            "RedemptionBillId" uuid,
            "RedemptionOrderItemId" uuid,
            "RedeemedByEmployeeId" uuid,
            "RedeemedAtUtc" timestamp with time zone,
            "OriginalUnitPrice" numeric(18,2),
            "OriginalItemName" character varying(255),
            "OperationId" uuid,
            CONSTRAINT "PK_VisitRewards" PRIMARY KEY ("Id"),
            CONSTRAINT "FK_VisitRewards_Restaurants_RestaurantId" FOREIGN KEY ("RestaurantId") REFERENCES "Restaurants" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "FK_VisitRewards_Customers_CustomerId" FOREIGN KEY ("CustomerId") REFERENCES "Customers" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "FK_VisitRewards_MenuItems_MenuItemId" FOREIGN KEY ("MenuItemId") REFERENCES "MenuItems" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "FK_VisitRewards_TableBills_RedemptionBillId" FOREIGN KEY ("RedemptionBillId") REFERENCES "TableBills" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "FK_VisitRewards_OrderItems_RedemptionOrderItemId" FOREIGN KEY ("RedemptionOrderItemId") REFERENCES "OrderItems" ("Id") ON DELETE RESTRICT,
            CONSTRAINT "CK_VisitRewards_Cycle" CHECK ("Cycle" > 0),
            CONSTRAINT "CK_VisitRewards_Redemption" CHECK (("RedemptionBillId" IS NULL AND "RedemptionOrderItemId" IS NULL AND "OperationId" IS NULL AND "RedeemedAtUtc" IS NULL AND "RedeemedByEmployeeId" IS NULL AND "OriginalUnitPrice" IS NULL AND "OriginalItemName" IS NULL) OR ("RedemptionBillId" IS NOT NULL AND "RedemptionOrderItemId" IS NOT NULL AND "OperationId" IS NOT NULL AND "RedeemedAtUtc" IS NOT NULL AND "RedeemedByEmployeeId" IS NOT NULL AND "OriginalUnitPrice" IS NOT NULL AND "OriginalUnitPrice" > 0 AND "OriginalItemName" IS NOT NULL))
        );
        CREATE UNIQUE INDEX "IX_VisitRewards_RestaurantId_CustomerId_Cycle" ON "VisitRewards" ("RestaurantId", "CustomerId", "Cycle");
        CREATE UNIQUE INDEX "IX_VisitRewards_RestaurantId_OperationId" ON "VisitRewards" ("RestaurantId", "OperationId");
        CREATE UNIQUE INDEX "IX_VisitRewards_RedemptionOrderItemId" ON "VisitRewards" ("RedemptionOrderItemId");
        CREATE UNIQUE INDEX "IX_VisitRewards_RedemptionBillId" ON "VisitRewards" ("RedemptionBillId");
        CREATE INDEX "IX_VisitRewards_CustomerId" ON "VisitRewards" ("CustomerId");
        CREATE INDEX "IX_VisitRewards_MenuItemId" ON "VisitRewards" ("MenuItemId");
        ALTER TABLE "SettledBillItemCosts" ADD COLUMN "VisitRewardId" uuid;
        CREATE UNIQUE INDEX "IX_SettledBillItemCosts_VisitRewardId" ON "SettledBillItemCosts" ("VisitRewardId");
        ALTER TABLE "SettledBillItemCosts" ADD CONSTRAINT "FK_SettledBillItemCosts_VisitRewards_VisitRewardId" FOREIGN KEY ("VisitRewardId") REFERENCES "VisitRewards" ("Id") ON DELETE RESTRICT;
        """);
    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("Visit and reward audit records must be preserved. Use a reviewed recovery plan.");
}
