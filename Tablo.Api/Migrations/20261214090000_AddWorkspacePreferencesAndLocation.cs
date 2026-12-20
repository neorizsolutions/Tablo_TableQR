using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;
namespace Tablo.Api.Migrations;
[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214090000_AddWorkspacePreferencesAndLocation")]
public class AddWorkspacePreferencesAndLocation : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE "Restaurants" ADD COLUMN "City" varchar(100) NULL, ADD COLUMN "State" varchar(100) NULL, ADD COLUMN "PinCode" varchar(6) NULL;
        ALTER TABLE "WorkspaceNotifications" ADD COLUMN "PublishedAtUtc" timestamp with time zone NULL;
        CREATE INDEX "IX_WorkspaceNotifications_Pending" ON "WorkspaceNotifications" ("CreatedAtUtc") WHERE "PublishedAtUtc" IS NULL;
        ALTER TABLE "WorkspaceNotificationPreferences" ADD COLUMN "MutedKinds" text[] NOT NULL DEFAULT '{}';
        """);
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn("City", "Restaurants"); migrationBuilder.DropColumn("State", "Restaurants"); migrationBuilder.DropColumn("PinCode", "Restaurants");
        migrationBuilder.Sql("DROP INDEX \"IX_WorkspaceNotifications_Pending\";");
        migrationBuilder.DropColumn("PublishedAtUtc", "WorkspaceNotifications");
        migrationBuilder.DropColumn("MutedKinds", "WorkspaceNotificationPreferences");
    }
}
