using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Weather;
using Pspsps.Domain.Weather;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// Each world's weather, end to end: a cat coming into a room is given it with the room, every tab is told when it changes,
/// and only an admin, from the admin app, holds the season or starts weather to see it.
/// </summary>
public sealed class WeatherTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static Uri Api(string path) => new($"/api/admin/weather{path}", UriKind.Relative);

    private static HttpClient ClientFor(string cookie)
    {
        var client = Game.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
        client.DefaultRequestHeaders.Add("Cookie", cookie);
        return client;
    }

    private static async Task<HttpClient> AdminClientAsync()
    {
        var (player, cookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(player.Id);
        return ClientFor(cookie);
    }

    private static async Task<HttpResponseMessage> SendAsync(HttpClient client, HttpMethod method, string path, object? body = null, string site = "same-origin")
    {
        using var request = new HttpRequestMessage(method, Api(path));
        request.Headers.Add("Sec-Fetch-Site", site);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body, options: JsonOptions.Web);
        }

        return await client.SendAsync(request);
    }

    private static async Task HoldSeasonAsync(HttpClient admin, string holding)
    {
        using var response = await SendAsync(admin, HttpMethod.Put, "/season", new { holding });
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK), await response.Content.ReadAsStringAsync());
    }

    [TearDown]
    public async Task GiveTheSeasonBackToTheCalendar()
    {
        using var admin = await AdminClientAsync();
        await HoldSeasonAsync(admin, "Automatic");
    }

    [Test]
    public async Task ACatComingIn_IsGivenItsWorldsWeather_WithTheRoom()
    {
        var (_, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;

        var room = await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "siamese");
        var cafe = await hub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");
        var now = await Game.Services.GetRequiredService<IGrainFactory>().GetGrain<IWeatherGrain>("siamese").Current();

        Assert.Multiple(() =>
        {
            Assert.That(room.Weather, Is.Not.Null);
            Assert.That(room.Weather!.Kind, Is.AnyOf("clear", "rain", "storm", "snow"));
            Assert.That(room.Weather.Until, Is.GreaterThan(room.Weather.Since));
            Assert.That(cafe.Weather, Is.EqualTo(now), "indoors too: the browser decides what shows there");
        });
    }

    [Test]
    public async Task AnAdminStartsAStorm_AndEveryTabIsTold_AndACatComingInSeesIt()
    {
        using var admin = await AdminClientAsync();
        await HoldSeasonAsync(admin, "NotWinter");
        var (_, watching) = await Game.ConnectGuestAsync();
        await using var _ = watching;
        var heard = new Recorder(watching);
        await watching.InvokeAsync<RoomSnapshot>("EnterWorld", "calico");

        using var started = await SendAsync(admin, HttpMethod.Post, "/worlds/calico/begin", new { kind = "storm" });
        var told = await heard.Next<(string World, WeatherView Weather)>("WeatherChanged", w => w.World == "calico" && w.Weather.Kind == "storm");
        var (_, arriving) = await Game.ConnectGuestAsync();
        await using var __ = arriving;
        var room = await arriving.InvokeAsync<RoomSnapshot>("EnterWorld", "calico");

        Assert.Multiple(() =>
        {
            Assert.That(started.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(told.Weather.Winter, Is.False);
            Assert.That(told.Weather.Until - told.Weather.Since, Is.InRange(TimeSpan.FromMinutes(4), TimeSpan.FromMinutes(7)));
            Assert.That(room.Weather, Is.EqualTo(told.Weather));
        });
    }

    [Test]
    public async Task HoldingTheSeasonAtWinter_IsKept_AndTurnsEveryWorld_AndSnowOnlyFallsInWinter()
    {
        using var admin = await AdminClientAsync();
        await HoldSeasonAsync(admin, "NotWinter");
        using var snowInSummer = await SendAsync(admin, HttpMethod.Post, "/worlds/tabby/begin", new { kind = "snow" });
        var (_, watching) = await Game.ConnectGuestAsync();
        await using var _ = watching;
        var heard = new Recorder(watching);

        using var held = await SendAsync(admin, HttpMethod.Put, "/season", new { holding = "Winter" });
        var overview = JsonNode.Parse(await held.Content.ReadAsStringAsync())!;
        var told = await heard.Next<(string World, WeatherView Weather)>("WeatherChanged", w => w.World == "tabby" && w.Weather.Winter);
        using var snow = await SendAsync(admin, HttpMethod.Post, "/worlds/tabby/begin", new { kind = "snow" });
        using var rain = await SendAsync(admin, HttpMethod.Post, "/worlds/tabby/begin", new { kind = "rain" });
        using var nowhere = await SendAsync(admin, HttpMethod.Post, "/worlds/atlantis/begin", new { kind = "snow" });

        await Assert.MultipleAsync(async () =>
        {
            Assert.That(snowInSummer.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
            Assert.That((await snowInSummer.Content.ReadFromJsonAsync<JsonObject>())!["message"]!.GetValue<string>(), Is.EqualTo(WeatherSchedule.SnowOnlyInWinter));
            Assert.That(held.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(overview["holding"]!.GetValue<string>(), Is.EqualTo("Winter"));
            Assert.That(overview["winter"]!.GetValue<bool>(), Is.True);
            Assert.That(overview["timeZone"]!.GetValue<string>(), Is.EqualTo("America/New_York"));
            Assert.That(overview["worlds"]!.AsArray().Where(w => !w!["weather"]!["winter"]!.GetValue<bool>()).Select(w => w!["id"]!.GetValue<string>()),
                Is.EqualTo(new[] { "sunny", "rainy" }), "every world but those where it is always summer");
            Assert.That(told.Weather.Kind, Is.Not.AnyOf("rain", "storm"), "no rain in winter");
            Assert.That(await Game.Get<ISeasonService>().GetAsync(CancellationToken.None), Is.EqualTo(SeasonOverride.Winter), "kept in the database");
            Assert.That(snow.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That((await snow.Content.ReadFromJsonAsync<JsonObject>())!["kind"]!.GetValue<string>(), Is.EqualTo("snow"));
            Assert.That(rain.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
            Assert.That(nowhere.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
        });
    }

    [TestCase("sunny", "clear")]
    [TestCase("rainy", "rain")]
    public async Task WhereTheWeatherNeverChanges_NoWinterAndNoOtherWeatherReachesACat_WhileAnotherWorldIsInWinter(string world, string kind)
    {
        using var admin = await AdminClientAsync();
        await HoldSeasonAsync(admin, "Winter");
        using var snow = await SendAsync(admin, HttpMethod.Post, "/worlds/tabby/begin", new { kind = "snow" });
        using var refused = await SendAsync(admin, HttpMethod.Post, $"/worlds/{world}/begin", new { kind = "storm" });
        var (_, wintryHub) = await Game.ConnectGuestAsync();
        await using var _ = wintryHub;
        var (_, summeryHub) = await Game.ConnectGuestAsync();
        await using var __ = summeryHub;

        var winter = await wintryHub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        var summer = await summeryHub.InvokeAsync<RoomSnapshot>("EnterWorld", world);
        var cafe = await summeryHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");
        var home = await summeryHub.InvokeAsync<RoomSnapshot>("GoHome");
        var back = await summeryHub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        var grain = Game.Services.GetRequiredService<IGrainFactory>().GetGrain<IWeatherGrain>(world);

        await Assert.MultipleAsync(async () =>
        {
            Assert.That(snow.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(refused.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
            Assert.That((await refused.Content.ReadFromJsonAsync<JsonObject>())!["message"]!.GetValue<string>(), Is.EqualTo(WeatherSchedule.NeverChangesHere));
            Assert.That((winter.Weather!.Kind, winter.Weather.Winter, winter.Weather.Climate), Is.EqualTo(("snow", true, (string?)null)));
            Assert.That((summer.Weather!.Kind, summer.Weather.Winter, summer.Weather.Climate), Is.EqualTo((kind, false, world)));
            Assert.That(summer.Weather.Since, Is.LessThan(DateTimeOffset.UtcNow.AddYears(-1)), "under way for long: nothing fades in");
            Assert.That(summer.Weather.Until, Is.GreaterThan(DateTimeOffset.UtcNow.AddYears(1)), "and nothing ends");
            Assert.That(cafe.Weather, Is.EqualTo(summer.Weather));
            Assert.That(home.Weather, Is.EqualTo(summer.Weather), "a home is in the world the cat came from");
            Assert.That(back.Weather!.Winter, Is.True, "the same cat in another world is in winter again");
            Assert.That(await grain.Current(), Is.EqualTo(summer.Weather), "its grain says the same as the hub");
            Assert.That(await grain.Recheck(SeasonOverride.Winter), Is.EqualTo(summer.Weather));
        });
    }

    [Test]
    public async Task ARecheck_TakesTheAdminsWord_EvenWhereThePodReadTheSeasonMomentsAgo()
    {
        // Another pod read "Automatic" moments ago; the admin saved "NotWinter" elsewhere: the recheck carries the word itself.
        var grains = Game.Services.GetRequiredService<IGrainFactory>();
        var grain = grains.GetGrain<IWeatherGrain>("tabby");
        await grain.Current();
        using var admin = await AdminClientAsync();
        await HoldSeasonAsync(admin, "Automatic");
        var (adminPlayer, _) = await Game.SignInGuestAsync();
        Game.Admins.Add(adminPlayer.Id);
        await Game.Get<ISeasonService>().SetAsync(adminPlayer.Id, SeasonOverride.NotWinter, CancellationToken.None);

        var rechecked = await grain.Recheck(SeasonOverride.NotWinter);

        Assert.That(rechecked.Winter, Is.False);
    }

    [Test]
    public async Task AWorldsGrainComingUp_TellsEveryTabItsWeather()
    {
        var (_, watching) = await Game.ConnectGuestAsync();
        await using var _ = watching;
        var heard = new Recorder(watching);
        var world = $"test-{Guid.NewGuid():N}";

        var now = await Game.Services.GetRequiredService<IGrainFactory>().GetGrain<IWeatherGrain>(world).Current();

        Assert.That(await heard.Saw<(string World, WeatherView Weather)>("WeatherChanged", w => w.World == world && w.Weather == now, TimeSpan.FromSeconds(10)), Is.True);
    }

    [Test]
    public async Task ThePreviewWorldsWeather_IsToldToNobody()
    {
        using var admin = await AdminClientAsync();
        await HoldSeasonAsync(admin, "NotWinter");
        var (_, watching) = await Game.ConnectGuestAsync();
        await using var _ = watching;
        var heard = new Recorder(watching);

        using var started = await SendAsync(admin, HttpMethod.Post, "/worlds/preview/begin", new { kind = "storm" });

        await Assert.MultipleAsync(async () =>
        {
            Assert.That(started.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(await heard.Saw<(string World, WeatherView Weather)>("WeatherChanged", w => w.World == "preview", TimeSpan.FromSeconds(3)), Is.False);
        });
    }

    [Test]
    public async Task TheWeatherEndpoints_AreForAdminsOnly_AndChangesComeOnlyFromTheAdminApp()
    {
        var (_, cookie) = await Game.SignInGuestAsync();
        using var guest = ClientFor(cookie);
        using var admin = await AdminClientAsync();

        using var look = await SendAsync(guest, HttpMethod.Get, "");
        using var hold = await SendAsync(guest, HttpMethod.Put, "/season", new { holding = "Winter" });
        using var begin = await SendAsync(guest, HttpMethod.Post, "/worlds/tabby/begin", new { kind = "clear" });
        using var crossSite = await SendAsync(admin, HttpMethod.Put, "/season", new { holding = "Winter" }, site: "cross-site");
        using var adminLook = await SendAsync(admin, HttpMethod.Get, "");

        await Assert.MultipleAsync(async () =>
        {
            Assert.That(look.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(hold.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(begin.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(crossSite.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden), "an admin's change from another site is refused");
            Assert.That(adminLook.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(await Game.Get<ISeasonService>().GetAsync(CancellationToken.None), Is.EqualTo(SeasonOverride.Automatic), "nothing changed");
        });
    }
}
