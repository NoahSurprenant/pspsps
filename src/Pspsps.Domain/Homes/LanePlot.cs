namespace Pspsps.Domain.Homes;

/// <summary>
/// A plot of Cat Homes Lane that is a player's: which (the content names them), whose, and when its owner was last online. One
/// lane for the whole game, so a house stands on the same plot in every world. How the house looks is kept with the home
/// (<see cref="Home.Look"/>), so it is not lost with the plot.
/// </summary>
public sealed class LanePlot
{
    private LanePlot()
    {
        PlotId = null!;
    }

    private LanePlot(string plotId, Guid ownerId, DateTimeOffset now)
    {
        PlotId = plotId;
        OwnerId = ownerId;
        GivenAt = now;
        LastSeen = now;
    }

    public string PlotId { get; private set; }

    public Guid OwnerId { get; private set; }

    public DateTimeOffset GivenAt { get; private set; }

    public DateTimeOffset LastSeen { get; private set; }

    public static LanePlot Give(string plotId, Guid ownerId, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(plotId))
        {
            throw new DomainException("There is no such plot.");
        }

        return ownerId == Guid.Empty ? throw new DomainException("That cat doesn't exist.") : new LanePlot(plotId, ownerId, now);
    }
}
