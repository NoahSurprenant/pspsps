using Microsoft.AspNetCore.Http.Headers;
using Microsoft.Net.Http.Headers;
using Pspsps.Application.Rooms;

namespace Pspsps.Server.Game;

/// <summary>
/// The looks and the prop designs as the browser reads them: megabytes, the same for everyone, read again by every open tab
/// after a publish. Sent compressed, and not at all (304) to a browser that has them as they are.
/// </summary>
internal static class ContentAnswers
{
    public const string Looks = "/api/looks";

    public const string Props = "/api/props";

    // What the answers are written from besides the database: a build may write the same rows otherwise.
    private static readonly string Build = $"{typeof(ContentAnswers).Assembly.ManifestModule.ModuleVersionId:N}{typeof(Domain.Rooms.RoomLook).Assembly.ManifestModule.ModuleVersionId:N}";

    /// <summary>Compresses these answers alone. They hold nothing of the reader's, so compressing them over HTTPS gives nothing away.</summary>
    public static void UseContentCompression(this WebApplication app) =>
        app.UseWhen(context => context.Request.Path == Looks || context.Request.Path == Props, branch => branch.UseResponseCompression());

    /// <summary>
    /// Names the answer after what it is written from (<paramref name="kept"/>, read before the content is, so an answer is never
    /// older than its name); whether the browser has that one already, so 304 is all it needs.
    /// </summary>
    public static bool IsKnown(HttpContext context, IEnumerable<(string Id, DateTimeOffset UpdatedAt)> kept)
    {
        var tag = new EntityTagHeaderValue($"\"{LooksVersion.Of(kept.Append((Build, DateTimeOffset.UnixEpoch)))}\"", isWeak: true);
        ResponseHeaders headers = context.Response.GetTypedHeaders();
        headers.ETag = tag;
        // Kept, and asked about each time.
        headers.CacheControl = new CacheControlHeaderValue { NoCache = true };
        return context.Request.GetTypedHeaders().IfNoneMatch.Any(known => known.Compare(tag, useStrongComparison: false));
    }
}
