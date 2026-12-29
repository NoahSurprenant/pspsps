using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Pspsps.Application.Players;

namespace Pspsps.Integration.Test;

/// <summary>/api/me: the client asks it on every page load, signed in or not.</summary>
public sealed class MeEndpointTests
{
    private static GameFactory Game => PostgresFixture.Game;

    [Test]
    public async Task SignedOut_IsNoContentNotAnError()
    {
        using var client = Game.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });

        using var response = await client.GetAsync(new Uri("/api/me", UriKind.Relative));

        // A 401 here shows as an error in every visitor's browser console before they've done anything.
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NoContent));
    }

    [Test]
    public async Task SignedIn_ReturnsThePlayer()
    {
        using var client = Game.CreateClient();
        using var guest = await client.PostFromPageAsync("/auth/guest");
        var created = await guest.Content.ReadFromJsonAsync<PlayerProfile>(JsonOptions.Web);

        using var response = await client.GetAsync(new Uri("/api/me", UriKind.Relative));

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(await response.Content.ReadFromJsonAsync<PlayerProfile>(JsonOptions.Web), Is.EqualTo(created));
    }

    /// <summary>A sign-in page left open in another tab still asks for a guest: the browser's own cat comes back.</summary>
    [Test]
    public async Task AskingForAGuest_WhileSignedIn_GivesTheSamePlayer_AndKeepsTheirCookie()
    {
        using var client = Game.CreateClient();
        var first = await GuestAsync(client);

        using var again = await client.PostFromPageAsync("/auth/guest");

        Assert.That(again.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That((await again.Content.ReadFromJsonAsync<PlayerProfile>(JsonOptions.Web))!.Id, Is.EqualTo(first.Id));
        Assert.That(await MeAsync(client), Is.EqualTo(first.Id));
    }

    [Test]
    public async Task AskingForAGuest_AfterSigningOut_MakesANewCat()
    {
        using var client = Game.CreateClient();
        var first = await GuestAsync(client);
        using var signedOut = await client.PostFromPageAsync("/auth/logout");

        var second = await GuestAsync(client);

        Assert.That(second.Id, Is.Not.EqualTo(first.Id));
        Assert.That(await MeAsync(client), Is.EqualTo(second.Id));
    }

    [Test]
    public async Task AnotherSite_CantSignAPlayerOut_NorMakeThemAGuest()
    {
        using var client = Game.CreateClient();
        using var made = await client.PostFromPageAsync("/auth/guest", site: "cross-site");
        Assert.That(made.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
        Assert.That(await MeAsync(client), Is.Null);
        var tom = await GuestAsync(client);

        using var signedOut = await client.PostFromPageAsync("/auth/logout", site: "cross-site");

        Assert.That(signedOut.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
        Assert.That(await MeAsync(client), Is.EqualTo(tom.Id), "still signed in");
    }

    private static async Task<PlayerProfile> GuestAsync(HttpClient client)
    {
        using var response = await client.PostFromPageAsync("/auth/guest");
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<PlayerProfile>(JsonOptions.Web))!;
    }

    private static async Task<Guid?> MeAsync(HttpClient client)
    {
        using var response = await client.GetAsync(new Uri("/api/me", UriKind.Relative));
        return response.StatusCode == HttpStatusCode.OK
            ? (await response.Content.ReadFromJsonAsync<PlayerProfile>(JsonOptions.Web))!.Id
            : null;
    }
}
