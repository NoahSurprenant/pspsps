using System.Security.Claims;
using Pspsps.Application.Moderation;
using Pspsps.Application.Weather;
using Pspsps.Domain;
using Pspsps.Domain.Weather;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Auth;
using Pspsps.Server.Game;

namespace Pspsps.Server.Moderation;

/// <summary>What the admin app reads and does to the weather (<c>/api/admin/weather</c>): admins only, and changes only from the admin app itself.</summary>
public static class WeatherEndpoints
{
    public static void MapWeather(this RouteGroupBuilder admin)
    {
        var weather = admin.MapGroup("/weather");

        weather.MapGet("", (ClaimsPrincipal user, IModerationService moderation, SeasonClock seasons, IGrainFactory grains, TimeProvider time) =>
            Admin(user, moderation, async () => Results.Ok(await OverviewAsync(seasons, grains, time, recheck: null))));

        // Holds the season at winter or not winter, or gives it back to the calendar; every world looks again at once.
        weather.MapPut("/season", (SeasonRequestView body, HttpRequest request, ClaimsPrincipal user, IModerationService moderation,
            ISeasonService season, SeasonClock seasons, IGrainFactory grains, TimeProvider time) =>
            Change(request, user, moderation, async adminId =>
            {
                await season.SetAsync(adminId, body.Holding, CancellationToken.None);
                seasons.Held(body.Holding);
                return Results.Ok(await OverviewAsync(seasons, grains, time, recheck: body.Holding));
            }));

        // Starts weather in one world now, to see it: a shower, a storm, snowfall (in winter), or clear skies.
        weather.MapPost("/worlds/{worldId}/begin", (string worldId, BeginWeatherRequestView body, HttpRequest request, ClaimsPrincipal user,
            IModerationService moderation, IGrainFactory grains) =>
            Change(request, user, moderation, async _ =>
            {
                if (WorldCatalog.Find(worldId) is null)
                {
                    return Results.NotFound();
                }

                try
                {
                    return Results.Ok(await grains.GetGrain<IWeatherGrain>(worldId).Begin(body.Kind));
                }
                catch (GameRuleException e)
                {
                    return Results.BadRequest(new { message = e.Message });
                }
            }));
    }

    // <recheck>: the season an admin just held it at, which every world looks at again; null to only read.
    private static async Task<WeatherOverviewView> OverviewAsync(SeasonClock seasons, IGrainFactory grains, TimeProvider time, SeasonOverride? recheck)
    {
        var holding = await seasons.HoldingAsync();
        var worlds = new List<WorldWeatherView>();
        foreach (var world in WorldCatalog.All.Append(WorldCatalog.Preview))
        {
            var grain = grains.GetGrain<IWeatherGrain>(world.Id);
            worlds.Add(new WorldWeatherView(world.Id, world.Name, recheck is { } holding ? await grain.Recheck(holding) : await grain.Current()));
        }

        return new WeatherOverviewView(holding, Seasons.IsWinter(time.GetUtcNow(), holding), Seasons.TimeZone, worlds);
    }

    private static async Task<IResult> Admin(ClaimsPrincipal user, IModerationService moderation, Func<Task<IResult>> act) =>
        user.GetPlayerId() is { } adminId && moderation.IsAdmin(adminId)
            ? await act()
            : Results.StatusCode(StatusCodes.Status403Forbidden);

    private static async Task<IResult> Change(
        HttpRequest request, ClaimsPrincipal user, IModerationService moderation, Func<Guid, Task<IResult>> act)
    {
        if (!SameOriginRequest.IsFromThisSite(request) || user.GetPlayerId() is not { } adminId || !moderation.IsAdmin(adminId))
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        try
        {
            return await act(adminId);
        }
        catch (DomainException e)
        {
            return Results.BadRequest(new { message = e.Message });
        }
    }
}

/// <summary>What the admins hold the season at.</summary>
public sealed record SeasonRequestView(SeasonOverride Holding);

/// <summary>The weather to start now: "clear", "rain", "storm" or "snow".</summary>
public sealed record BeginWeatherRequestView(string Kind);

/// <summary>A world's weather, for the admin app.</summary>
public sealed record WorldWeatherView(string Id, string Name, WeatherView Weather);

/// <summary>The season (what the admins hold it at, and whether it is winter now, by the calendar of <c>TimeZone</c>) and every world's weather.</summary>
public sealed record WeatherOverviewView(SeasonOverride Holding, bool Winter, string TimeZone, IReadOnlyList<WorldWeatherView> Worlds);
