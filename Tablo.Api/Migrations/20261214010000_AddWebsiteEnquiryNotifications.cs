using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;
#nullable disable
namespace Tablo.Api.Migrations;
[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214010000_AddWebsiteEnquiryNotifications")]
public class AddWebsiteEnquiryNotifications : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>("Status", "WebsiteEnquiries", type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "New");
        migrationBuilder.AddColumn<DateTime>("UpdatedAtUtc", "WebsiteEnquiries", type: "timestamp with time zone", nullable: true);
        // Existing enquiries stay in the inbox without sending a surprise backlog.
        migrationBuilder.AddColumn<string>("EmailStatus", "WebsiteEnquiries", type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "NotQueued");
        migrationBuilder.AddColumn<string>("NotificationEmail", "WebsiteEnquiries", type: "character varying(200)", maxLength: 200, nullable: false, defaultValue: "");
        migrationBuilder.AddColumn<int>("EmailAttempts", "WebsiteEnquiries", type: "integer", nullable: false, defaultValue: 0);
        migrationBuilder.AddColumn<DateTime>("EmailSentAtUtc", "WebsiteEnquiries", type: "timestamp with time zone", nullable: true);
        migrationBuilder.AddColumn<DateTime>("EmailNextAttemptAtUtc", "WebsiteEnquiries", type: "timestamp with time zone", nullable: true);
        migrationBuilder.AddColumn<DateTime>("EmailLeaseUntilUtc", "WebsiteEnquiries", type: "timestamp with time zone", nullable: true);
        migrationBuilder.AddColumn<Guid>("EmailLeaseId", "WebsiteEnquiries", type: "uuid", nullable: false, defaultValue: Guid.Empty);
        migrationBuilder.AddColumn<string>("EmailLastError", "WebsiteEnquiries", type: "character varying(200)", maxLength: 200, nullable: false, defaultValue: "");
        migrationBuilder.AddColumn<string>("EmailProviderMessageId", "WebsiteEnquiries", type: "character varying(500)", maxLength: 500, nullable: false, defaultValue: "");
        migrationBuilder.CreateIndex("IX_WebsiteEnquiries_CreatedAtUtc", "WebsiteEnquiries", "CreatedAtUtc");
        migrationBuilder.CreateIndex("IX_WebsiteEnquiries_EmailStatus_EmailNextAttemptAtUtc", "WebsiteEnquiries", new[] { "EmailStatus", "EmailNextAttemptAtUtc" });
    }
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex("IX_WebsiteEnquiries_CreatedAtUtc", "WebsiteEnquiries");
        migrationBuilder.DropIndex("IX_WebsiteEnquiries_EmailStatus_EmailNextAttemptAtUtc", "WebsiteEnquiries");
        foreach (var column in new[] { "Status", "UpdatedAtUtc", "EmailStatus", "NotificationEmail", "EmailAttempts", "EmailSentAtUtc", "EmailNextAttemptAtUtc", "EmailLeaseUntilUtc", "EmailLeaseId", "EmailLastError", "EmailProviderMessageId" })
            migrationBuilder.DropColumn(column, "WebsiteEnquiries");
    }
}
