using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Tablo.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddPrivateCustomerVisits : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "CreatedByEmployeeId",
                table: "DiningGroups",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<int>(
                name: "GuestCount",
                table: "DiningGroups",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "CustomerVisits",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RestaurantId = table.Column<Guid>(type: "uuid", nullable: false),
                    TableId = table.Column<Guid>(type: "uuid", nullable: false),
                    DiningGroupId = table.Column<Guid>(type: "uuid", nullable: true),
                    BillId = table.Column<Guid>(type: "uuid", nullable: true),
                    GuestCount = table.Column<int>(type: "integer", nullable: false),
                    JoinCodeHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    BillRequestedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    AcceptedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    ClosedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CustomerVisits", x => x.Id);
                    table.UniqueConstraint("AK_CustomerVisits_RestaurantId_Id", x => new { x.RestaurantId, x.Id });
                    table.ForeignKey(
                        name: "FK_CustomerVisits_DiningGroups_RestaurantId_DiningGroupId",
                        columns: x => new { x.RestaurantId, x.DiningGroupId },
                        principalTable: "DiningGroups",
                        principalColumns: new[] { "RestaurantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CustomerVisits_RestaurantTables_RestaurantId_TableId",
                        columns: x => new { x.RestaurantId, x.TableId },
                        principalTable: "RestaurantTables",
                        principalColumns: new[] { "RestaurantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "CustomerVisitSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RestaurantId = table.Column<Guid>(type: "uuid", nullable: false),
                    VisitId = table.Column<Guid>(type: "uuid", nullable: false),
                    TokenHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ExpiresAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CustomerVisitSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CustomerVisitSessions_CustomerVisits_RestaurantId_VisitId",
                        columns: x => new { x.RestaurantId, x.VisitId },
                        principalTable: "CustomerVisits",
                        principalColumns: new[] { "RestaurantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CustomerVisits_RestaurantId_DiningGroupId",
                table: "CustomerVisits",
                columns: new[] { "RestaurantId", "DiningGroupId" });

            migrationBuilder.CreateIndex(
                name: "IX_CustomerVisits_RestaurantId_TableId",
                table: "CustomerVisits",
                columns: new[] { "RestaurantId", "TableId" });

            migrationBuilder.CreateIndex(
                name: "IX_CustomerVisitSessions_RestaurantId_VisitId",
                table: "CustomerVisitSessions",
                columns: new[] { "RestaurantId", "VisitId" });

            migrationBuilder.CreateIndex(
                name: "IX_CustomerVisitSessions_TokenHash",
                table: "CustomerVisitSessions",
                column: "TokenHash",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CustomerVisitSessions");

            migrationBuilder.DropTable(
                name: "CustomerVisits");

            migrationBuilder.DropColumn(
                name: "GuestCount",
                table: "DiningGroups");

            migrationBuilder.AlterColumn<Guid>(
                name: "CreatedByEmployeeId",
                table: "DiningGroups",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);
        }
    }
}
