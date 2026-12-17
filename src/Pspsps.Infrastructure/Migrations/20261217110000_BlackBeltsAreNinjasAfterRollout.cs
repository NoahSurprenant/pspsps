using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>
    /// <see cref="BlackBeltsAreNinjas"/> again, for cats who reached 88 wins on a pod of the old rules while it ran (during a
    /// rolling update). Meant to be applied once the old pods are gone; it changes nothing for anyone the first made a ninja.
    /// </summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261217110000_BlackBeltsAreNinjasAfterRollout")]
    public partial class BlackBeltsAreNinjasAfterRollout : Migration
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
