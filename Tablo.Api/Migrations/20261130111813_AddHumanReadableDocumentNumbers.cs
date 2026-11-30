using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Tablo.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddHumanReadableDocumentNumbers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "BillNumber",
                table: "TableBills",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "BillSequenceNumber",
                table: "TableBills",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "NextBillNumber",
                table: "RestaurantOrderSequences",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<int>(
                name: "NextReceiptNumber",
                table: "RestaurantOrderSequences",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<string>(
                name: "ReceiptNumber",
                table: "BillPayments",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ReceiptSequenceNumber",
                table: "BillPayments",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_TableBills_RestaurantId_BillSequenceNumber",
                table: "TableBills",
                columns: new[] { "RestaurantId", "BillSequenceNumber" });

            migrationBuilder.CreateIndex(
                name: "IX_BillPayments_RestaurantId_ReceiptSequenceNumber",
                table: "BillPayments",
                columns: new[] { "RestaurantId", "ReceiptSequenceNumber" });

            migrationBuilder.Sql("""
                WITH numbered_bills AS (
                    SELECT "Id",
                           ROW_NUMBER() OVER (PARTITION BY "RestaurantId" ORDER BY "CreatedAtUtc", "Id")::integer AS seq
                    FROM "TableBills"
                )
                UPDATE "TableBills" tb
                SET "BillSequenceNumber" = nb.seq,
                    "BillNumber" = 'BILL-' || LPAD(nb.seq::text, 4, '0')
                FROM numbered_bills nb
                WHERE tb."Id" = nb."Id";

                WITH numbered_payments AS (
                    SELECT "Id",
                           ROW_NUMBER() OVER (PARTITION BY "RestaurantId" ORDER BY "CollectedAtUtc", "Id")::integer AS seq
                    FROM "BillPayments"
                )
                UPDATE "BillPayments" bp
                SET "ReceiptSequenceNumber" = np.seq,
                    "ReceiptNumber" = 'RCPT-' || LPAD(np.seq::text, 4, '0')
                FROM numbered_payments np
                WHERE bp."Id" = np."Id";

                INSERT INTO "RestaurantOrderSequences" ("RestaurantId", "NextOrderNumber", "NextBillNumber", "NextReceiptNumber")
                SELECT r."Id",
                       COALESCE((SELECT MAX(o."OrderNumber") FROM "Orders" o WHERE o."RestaurantId" = r."Id"), 0) + 1,
                       COALESCE((SELECT MAX(tb."BillSequenceNumber") FROM "TableBills" tb WHERE tb."RestaurantId" = r."Id"), 0) + 1,
                       COALESCE((SELECT MAX(bp."ReceiptSequenceNumber") FROM "BillPayments" bp WHERE bp."RestaurantId" = r."Id"), 0) + 1
                FROM "Restaurants" r
                ON CONFLICT ("RestaurantId") DO UPDATE
                SET "NextBillNumber" = GREATEST("RestaurantOrderSequences"."NextBillNumber", EXCLUDED."NextBillNumber"),
                    "NextReceiptNumber" = GREATEST("RestaurantOrderSequences"."NextReceiptNumber", EXCLUDED."NextReceiptNumber");
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_TableBills_RestaurantId_BillSequenceNumber",
                table: "TableBills");

            migrationBuilder.DropIndex(
                name: "IX_BillPayments_RestaurantId_ReceiptSequenceNumber",
                table: "BillPayments");

            migrationBuilder.DropColumn(
                name: "BillNumber",
                table: "TableBills");

            migrationBuilder.DropColumn(
                name: "BillSequenceNumber",
                table: "TableBills");

            migrationBuilder.DropColumn(
                name: "NextBillNumber",
                table: "RestaurantOrderSequences");

            migrationBuilder.DropColumn(
                name: "NextReceiptNumber",
                table: "RestaurantOrderSequences");

            migrationBuilder.DropColumn(
                name: "ReceiptNumber",
                table: "BillPayments");

            migrationBuilder.DropColumn(
                name: "ReceiptSequenceNumber",
                table: "BillPayments");
        }
    }
}
