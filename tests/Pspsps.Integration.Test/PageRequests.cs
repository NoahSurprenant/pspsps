namespace Pspsps.Integration.Test;

/// <summary>Requests as the game's own page sends them.</summary>
internal static class PageRequests
{
    /// <summary>A POST with nothing in it, marked as the browser marks one of the page's own (<c>Sec-Fetch-Site</c>).</summary>
    public static async Task<HttpResponseMessage> PostFromPageAsync(this HttpClient client, string path, string site = "same-origin")
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(path, UriKind.Relative));
        request.Headers.Add("Sec-Fetch-Site", site);
        return await client.SendAsync(request);
    }
}
