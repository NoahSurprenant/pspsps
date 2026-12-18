namespace Pspsps.Domain.Dojo;

/// <summary>
/// What a game of Snow Forts pays, counted on the server: <see cref="Win"/>, <see cref="Draw"/> or <see cref="Loss"/>
/// coins; nothing for a game left before its end, nor for one whose cards the clock placed more than twice. A game
/// shorter than <see cref="FullPayAfter"/> pays that share of it, so no way of playing, however quick, earns more than
/// one coin a second: one game at a time, sixty a minute at the very most.
/// </summary>
public static class FortsPay
{
    public const int Win = 45;
    public const int Draw = 20;
    public const int Loss = 10;

    /// <summary>The fewest cards a player must place themselves for the game to pay.</summary>
    public const int PlacedToBePaid = SnowForts.HandSize - 2;

    /// <summary>A game this long or longer is paid in full; a shorter one, its share.</summary>
    public static TimeSpan FullPayAfter { get; } = TimeSpan.FromSeconds(45);

    /// <summary>What <paramref name="player"/>'s game pays them, once over.</summary>
    public static int Coins(SnowForts game, Guid player)
    {
        var side = game.Player(player);
        if (side is null || !game.Over || game.Forfeited || game.EndedAt is not { } ended)
        {
            return 0;
        }

        return Coins(game.OutcomeFor(player), ended - game.StartedAt, side.PlacedThemselves);
    }

    /// <summary>What a game that ended in <paramref name="outcome"/> after <paramref name="lasted"/> pays, with <paramref name="placed"/> cards the player placed.</summary>
    public static int Coins(FortsOutcome outcome, TimeSpan lasted, int placed)
    {
        if (placed < PlacedToBePaid || lasted <= TimeSpan.Zero)
        {
            return 0;
        }

        var full = outcome switch
        {
            FortsOutcome.Won => Win,
            FortsOutcome.Drawn => Draw,
            FortsOutcome.Lost => Loss,
            _ => 0,
        };
        return lasted >= FullPayAfter ? full : (int)(full * lasted.TotalSeconds / FullPayAfter.TotalSeconds);
    }
}
