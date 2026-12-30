using System.Security.Claims;
using Pspsps.Application.Moderation;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Auth;
using Pspsps.Server.Game;

namespace Pspsps.Server.Moderation;

/// <summary>
/// The players, for the admin page (<c>/api/admin/players</c>): admins only, as everything under <c>/api/admin</c>. What is
/// looked for is sent in a POST's body, not in its URL: a name, an email or an address there would be in every request log on
/// the way.
/// </summary>
public static class PlayersEndpoints
{
    public static void MapPlayers(this RouteGroupBuilder admin)
    {
        var players = admin.MapGroup("/players");

        players.MapPost("/search", async (
            PlayerSearchView body, HttpContext http, IModerationService moderation, IPlayerDirectory directory,
            OnlinePlayers playing, ClientAddresses addresses, CancellationToken ct) =>
        {
            if (!SameOriginRequest.IsFromThisSite(http.Request) || AdminOf(http, moderation) is not { } adminId)
            {
                return Results.StatusCode(StatusCodes.Status403Forbidden);
            }

            NeverKept(http);
            var online = await playing.NowAsync();
            var found = await directory.ListAsync(
                adminId,
                new PlayerSearch(body.Text, body.Filter, body.Page)
                {
                    Online = [.. online.Keys],
                    NetworkHash = addresses.HashOfText(body.Text),
                },
                ct);
            var places = await playing.PlacesAsync(found.Players.Select(p => p.PlayerId), online);
            return Results.Ok(new PlayerPageView(
                [.. found.Players.Select(p => PlayerLineView.From(p, online, places))], found.Total, found.Page,
                PlayerSearch.PageSize, online.Count, addresses.Enabled));
        });

        players.MapGet("/{playerId:guid}", async (
            Guid playerId, HttpContext http, IModerationService moderation, IPlayerDirectory directory, OnlinePlayers playing,
            IRoomLibrary rooms, ClientAddresses addresses, CancellationToken ct) =>
        {
            if (AdminOf(http, moderation) is not { } adminId)
            {
                return Results.StatusCode(StatusCodes.Status403Forbidden);
            }

            NeverKept(http);
            if (await directory.FindAsync(adminId, playerId, ct) is not { } record)
            {
                return Results.NotFound(new { message = "That cat doesn't exist." });
            }

            var online = await playing.NowAsync();
            var places = await playing.PlacesAsync([playerId], online);
            return Results.Ok(PlayerRecordView.From(record, PlayerLineView.From(record.Player, online, places), rooms, addresses.Enabled));
        });
    }

    private static Guid? AdminOf(HttpContext http, IModerationService moderation) =>
        http.User.GetPlayerId() is { } adminId && moderation.IsAdmin(adminId) ? adminId : null;

    // Addresses and logins stay out of every cache, the browser's too.
    private static void NeverKept(HttpContext http) => http.Response.Headers.CacheControl = "no-store";
}

/// <summary>What the list is asked for: words to look for, a filter ("Everyone", "Online", "Guests", "SignedIn", "Sanctioned"), and the page (0 the first).</summary>
public sealed record PlayerSearchView(string? Text = null, PlayerFilter Filter = PlayerFilter.Everyone, int Page = 0);

/// <summary>A page of players, how many there are in all and how many are playing, and whether addresses are kept (only with network bans on).</summary>
public sealed record PlayerPageView(
    IReadOnlyList<PlayerLineView> Players, int Total, int Page, int PageSize, int OnlineNow, bool AddressesKept);

/// <summary>A login of a player's, as its provider calls the account; whatever isn't known is null.</summary>
public sealed record PlayerLoginView(
    string Provider, string? Name, string? Email, string Account, DateTimeOffset? LinkedAt, DateTimeOffset? LastUsed);

/// <summary>A player on the list. Place: where they are, to read, when online. Times and address null: not known.</summary>
public sealed record PlayerLineView(
    Guid PlayerId, string DisplayName, string FurColor, bool IsGuest, DateTimeOffset CreatedAt, DateTimeOffset? LastSeen, bool Online,
    string? Place, IReadOnlyList<PlayerLoginView> Logins, string? Address, bool AddressIsLocal, bool Banned, bool Muted, int Warnings)
{
    public static PlayerLineView From(
        PlayerLine line, IReadOnlyDictionary<Guid, WorldDefinition> online, IReadOnlyDictionary<Guid, string> places)
    {
        ArgumentNullException.ThrowIfNull(line);
        ArgumentNullException.ThrowIfNull(online);
        ArgumentNullException.ThrowIfNull(places);
        return new(
            line.PlayerId, line.DisplayName, line.FurColor.ToString(), line.IsGuest, line.CreatedAt, line.LastSeen,
            online.ContainsKey(line.PlayerId), places.GetValueOrDefault(line.PlayerId),
            [
                .. line.Logins.Select(l => new PlayerLoginView(
                    l.Provider.ToString(), l.Name, l.Email, l.ProviderKey, l.LinkedAt, l.LastUsed)),
            ],
            line.Address, line.AddressIsLocal, line.Banned, line.Muted, line.Warnings);
    }
}

/// <summary>A report by or about a player. Place to read, Reason and Decision by name (null: open still).</summary>
public sealed record PlayerReportView(
    Guid Id, PlayerName Other, string Reason, string? Note, string Place, DateTimeOffset FiledAt, string? Decision)
{
    public static PlayerReportView From(PlayerReport report, IRoomLibrary rooms)
    {
        ArgumentNullException.ThrowIfNull(report);
        return new(
            report.Id, report.Other, report.Reason.ToString(), report.Note, OpenReportView.PlaceOf(report.WorldId, report.Room, rooms),
            report.FiledAt, report.Decision?.ToString());
    }
}

/// <summary>All the game knows of a player, as the admin page shows it.</summary>
public sealed record PlayerRecordView(
    PlayerLineView Player, bool IsAdmin, DateTimeOffset? RenamedAt, IReadOnlyList<string> EarlierNames,
    IReadOnlyList<PlayerAddressLine> Addresses, bool AddressesKept, PlayerBelongings Has, SanctionedPlayerView Standing,
    int ReportsAboutCount, IReadOnlyList<PlayerReportView> ReportsAbout, int ReportsByCount, IReadOnlyList<PlayerReportView> ReportsBy,
    IReadOnlyList<ModerationLogView> History)
{
    public static PlayerRecordView From(PlayerRecord record, PlayerLineView player, IRoomLibrary rooms, bool addressesKept)
    {
        ArgumentNullException.ThrowIfNull(record);
        return new(
            player, record.IsAdmin, record.RenamedAt, record.EarlierNames, record.Addresses, addressesKept, record.Has,
            SanctionedPlayerView.From(record.Standing), record.ReportsAboutCount,
            [.. record.ReportsAbout.Select(r => PlayerReportView.From(r, rooms))], record.ReportsByCount,
            [.. record.ReportsBy.Select(r => PlayerReportView.From(r, rooms))], [.. record.History.Select(ModerationLogView.From)]);
    }
}
