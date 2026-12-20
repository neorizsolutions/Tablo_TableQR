using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;
namespace Tablo.Api.Migrations;
[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214070000_AddWorkspaceNotifications")]
public class AddWorkspaceNotifications : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            CREATE TABLE "WorkspaceNotifications" (
                "Id" uuid PRIMARY KEY, "RestaurantId" uuid NOT NULL,
                "EventKey" varchar(240) NOT NULL, "Kind" varchar(40) NOT NULL,
                "RequiredMenuId" varchar(64) NOT NULL, "AudienceEmployeeId" uuid NULL,
                "ManagerOnly" boolean NOT NULL, "Title" varchar(300) NOT NULL,
                "OrderId" uuid NULL, "CreatedAtUtc" timestamp with time zone NOT NULL);
            CREATE UNIQUE INDEX "IX_WorkspaceNotifications_RestaurantId_EventKey" ON "WorkspaceNotifications" ("RestaurantId", "EventKey");
            CREATE INDEX "IX_WorkspaceNotifications_RestaurantId_CreatedAtUtc" ON "WorkspaceNotifications" ("RestaurantId", "CreatedAtUtc");
            CREATE TABLE "WorkspaceNotificationReads" (
                "NotificationId" uuid NOT NULL, "EmployeeId" uuid NOT NULL, "RestaurantId" uuid NOT NULL,
                "ReadAtUtc" timestamp with time zone NOT NULL, PRIMARY KEY ("NotificationId", "EmployeeId"));
            CREATE TABLE "WorkspaceNotificationPreferences" (
                "RestaurantId" uuid NOT NULL, "EmployeeId" uuid NOT NULL,
                "SoundEnabled" boolean NOT NULL, "Volume" integer NOT NULL CHECK ("Volume" BETWEEN 0 AND 100),
                "Sound" text NOT NULL CHECK ("Sound" IN ('chime','bell')), PRIMARY KEY ("RestaurantId", "EmployeeId"));
            """);
    }
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("WorkspaceNotificationReads");
        migrationBuilder.DropTable("WorkspaceNotificationPreferences");
        migrationBuilder.DropTable("WorkspaceNotifications");
    }
}
