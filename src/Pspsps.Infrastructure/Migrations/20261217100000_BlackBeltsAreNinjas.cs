using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>
    /// The black belt is now the Sensei's to give, and beating him (being a ninja) is the black belt: cats who earned it by
    /// 88 wins keep it, as ninjas.
    /// </summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261217100000_BlackBeltsAreNinjas")]
    public partial class BlackBeltsAreNinjas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE players SET is_ninja = true WHERE duel_wins >= 88 AND NOT is_ninja;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Who was made a ninja here and who beat the Sensei can't be told apart: both stay ninjas.
        }
    }
}
