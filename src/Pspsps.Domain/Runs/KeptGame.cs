using System.Globalization;

namespace Pspsps.Domain.Runs;

/// <summary>
/// A game a player plays on their own screen, kept while the server that timed it is replaced: what that server knew of it, for
/// the next one, which takes it out of the database as it reads it. One of each kind of game a player.
/// </summary>
public sealed class KeptGame
{
    /// <summary>How long after it was started a game is still worth keeping, or taking up: longer than any of them is paid for.</summary>
    public static TimeSpan Longest { get; } = TimeSpan.FromMinutes(45);

    public const int KindLength = 32;

    private KeptGame()
    {
        Kind = "";
    }

    public Guid PlayerId { get; private set; }

    /// <summary>Which game it is, and which run of it: "cart#7" (<see cref="KindOf"/>).</summary>
    public string Kind { get; private set; }

    /// <summary>The page's number for the run; 0 from a page that numbers none.</summary>
    public int Run => int.Parse(Kind.AsSpan(Kind.IndexOf('#', StringComparison.Ordinal) + 1), CultureInfo.InvariantCulture);

    public DateTimeOffset StartedAt { get; private set; }

    /// <summary>What it had scored by the server's own count, for a game the server counts.</summary>
    public double Scored { get; private set; }

    /// <summary>What it paid, when it has ended: said again to a browser that never heard; null while it goes.</summary>
    public int? Paid { get; private set; }

    /// <summary>What the kinds of every run of <paramref name="game"/> start with.</summary>
    public static string KindOf(string game) => game + "#";

    /// <summary>Whether it was started too long before <paramref name="now"/> to be going still.</summary>
    public bool IsOver(DateTimeOffset now) => now - StartedAt > Longest;

    public static KeptGame Of(Guid playerId, string game, int run, DateTimeOffset startedAt, double scored, int? paid) =>
        new() { PlayerId = playerId, Kind = KindOf(game) + run.ToString(CultureInfo.InvariantCulture), StartedAt = startedAt, Scored = scored, Paid = paid };
}
