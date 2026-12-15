using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tablo.Api.Data;

namespace Tablo.Api.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261215130000_AddGoogleReviewUrl")]
public class AddGoogleReviewUrl : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.AddColumn<string>(name: "GoogleReviewUrl", table: "Restaurants", type: "character varying(2048)", maxLength: 2048, nullable: true);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn(name: "GoogleReviewUrl", table: "Restaurants");
}
