using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;
namespace Tablo.Api.Migrations;
[DbContext(typeof(ApplicationDbContext))]
[Migration("20261214080000_AddRestaurantLogo")]
public class AddRestaurantLogo : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.AddColumn<string>("LogoUrl", "Restaurants", type: "character varying(1000)", maxLength: 1000, nullable: true);
    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropColumn("LogoUrl", "Restaurants");
}
