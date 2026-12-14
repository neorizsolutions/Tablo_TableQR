using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214040000_AddWaiterAssignments")]
public class AddWaiterAssignments : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE "RestaurantSettings" ADD COLUMN "WaiterAssignmentsEnabled" boolean NULL;
            ALTER TABLE "Orders"
                ADD COLUMN "TrackWaiter" boolean NULL,
                ADD COLUMN "AssignedWaiterId" uuid NULL,
                ADD COLUMN "AssignedWaiterName" character varying(201) NULL,
                ADD COLUMN "AssignedAtUtc" timestamp with time zone NULL;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn("WaiterAssignmentsEnabled", "RestaurantSettings");
        migrationBuilder.DropColumn("TrackWaiter", "Orders");
        migrationBuilder.DropColumn("AssignedWaiterId", "Orders");
        migrationBuilder.DropColumn("AssignedWaiterName", "Orders");
        migrationBuilder.DropColumn("AssignedAtUtc", "Orders");
    }
}
