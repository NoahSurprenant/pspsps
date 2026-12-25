using Pspsps.Domain;

namespace Pspsps.Server.Game;

internal sealed class SlideRaceGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ISlideRaceGrain
{
    private SlideTable? _table;

    /// <summary>The key of run <paramref name="run"/> of the room <paramref name="roomId"/>, seen from the room key <paramref name="roomKey"/>.</summary>
    internal static string KeyOf(string roomKey, string roomId, int run) => $"{roomKey}#slide:{roomId}:{run}";

    private SlideTable Table => _table ??= new SlideTable(SlideTable.RunOf(this.GetPrimaryKeyString()), time);

    public Task<SlideAnswer> Sit(Guid playerId, string name, int seats) => Answer(() => Table.Sit(playerId, name, seats));

    public Task<SlideAnswer> Look(Guid playerId) => Answer(() => Table.Look(playerId));

    public Task<SlideAnswer> Steer(Guid playerId, int steer, int tick) => Answer(() => Table.Steer(playerId, steer, tick));

    public Task<SlideAnswer> Leave(Guid playerId) => Answer(() => Table.Leave(playerId));

    private static Task<SlideAnswer> Answer(Func<SlideAnswer> act)
    {
        try
        {
            return Task.FromResult(act());
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }
    }
}
