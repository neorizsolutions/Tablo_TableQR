using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;
#nullable disable
namespace Tablo.Api.Migrations;
[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214000000_AddWebsiteEnquiries")]
public class AddWebsiteEnquiries : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "WebsiteEnquiries",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                Restaurant = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                Email = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                Phone = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: false),
                City = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                Plan = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                PreferredTime = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                Message = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                Kind = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                Consent = table.Column<bool>(type: "boolean", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_WebsiteEnquiries", x => x.Id));
    }
    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropTable("WebsiteEnquiries");
}
