using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR.Client;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>Everything the server sends one connection, read in order.</summary>
internal sealed class Recorder
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);

    private readonly Channel<(string Method, object Payload)> _events = Channel.CreateUnbounded<(string, object)>();

    public Recorder(HubConnection hub)
    {
        hub.On<CatView>("CatJoined", c => _events.Writer.TryWrite(("CatJoined", c)));
        hub.On<Guid>("CatLeft", id => _events.Writer.TryWrite(("CatLeft", id)));
        hub.On<Guid, double, double>("CatMoved", (id, x, z) => _events.Writer.TryWrite(("CatMoved", (id, x, z))));
        hub.On<ChatView>("ChatSaid", c => _events.Writer.TryWrite(("ChatSaid", c)));
        hub.On<EmoteView>("CatEmoted", e => _events.Writer.TryWrite(("CatEmoted", e)));
        hub.On<ThrowView>("CatThrew", t => _events.Writer.TryWrite(("CatThrew", t)));
        hub.On<string, WeatherView>("WeatherChanged", (world, weather) => _events.Writer.TryWrite(("WeatherChanged", (world, weather))));
        hub.On<List<PlotView>>("LaneChanged", plots => _events.Writer.TryWrite(("LaneChanged", plots)));
        hub.On<GardenView>("GardenChanged", g => _events.Writer.TryWrite(("GardenChanged", g)));
        hub.On<CatchView>("CatFished", c => _events.Writer.TryWrite(("CatFished", c)));
        hub.On<OutfitView>("CatDressed", o => _events.Writer.TryWrite(("CatDressed", o)));
        hub.On<RenameView>("CatRenamed", r => _events.Writer.TryWrite(("CatRenamed", r)));
        hub.On<string>("HomeRenamed", n => _events.Writer.TryWrite(("HomeRenamed", n)));
        hub.On<string>("Renamed", n => _events.Writer.TryWrite(("Renamed", n)));
        hub.On<Guid>("FriendsChanged", id => _events.Writer.TryWrite(("FriendsChanged", id)));
        hub.On<SanctionView>("Banned", ban => _events.Writer.TryWrite(("Banned", ban)));
        hub.On<SanctionView?>("Muted", mute => _events.Writer.TryWrite(("Muted", new MutedSaid(mute))));
        hub.On("Warned", () => _events.Writer.TryWrite(("Warned", true)));
        hub.On<List<MutedView>>("MutesChanged", m => _events.Writer.TryWrite(("MutesChanged", m)));
    }

    /// <summary>Whether a matching event arrives within <paramref name="within"/>.</summary>
    public async Task<bool> Saw<T>(string method, Func<T, bool> match, TimeSpan within)
    {
        using var timeout = new CancellationTokenSource(within);
        try
        {
            while (true)
            {
                var (name, payload) = await _events.Reader.ReadAsync(timeout.Token);
                if (name == method && payload is T value && match(value))
                {
                    return true;
                }
            }
        }
        catch (OperationCanceledException)
        {
            return false;
        }
    }

    /// <summary>A Muted event: the mute, or null when it was lifted.</summary>
    public sealed record MutedSaid(SanctionView? Mute);

    public async Task<T> Next<T>(string method, Func<T, bool> match)
    {
        using var timeout = new CancellationTokenSource(Wait);
        while (true)
        {
            var (name, payload) = await _events.Reader.ReadAsync(timeout.Token);
            if (name == method && payload is T value && match(value))
            {
                return value;
            }
        }
    }
}
