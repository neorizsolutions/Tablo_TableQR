using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261215140000_AllowSchoolBellNotificationSound")]
public class AllowSchoolBellNotificationSound : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE "WorkspaceNotificationPreferences"
            DROP CONSTRAINT "WorkspaceNotificationPreferences_Sound_check",
            ADD CONSTRAINT "CK_WorkspaceNotificationPreferences_Sound"
                CHECK ("Sound" IN ('chime', 'bell', 'school-bell'));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("School bell preferences may already exist. Use a reviewed recovery plan rather than removing a supported value.");
}
