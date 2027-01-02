using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Foraging;
using Pspsps.Application.Friends;
using Pspsps.Application.Homes;
using Pspsps.Application.Moderation;
using Pspsps.Application.Pets;
using Pspsps.Application.Players;
using Pspsps.Application.Rooms;
using Pspsps.Application.Safety;
using Pspsps.Application.Shop;
using Pspsps.Application.Weather;

namespace Pspsps.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton(Random.Shared);
        // Bans and mutes are timed by the system's clock, unless a test swaps this one for its own.
        services.AddKeyedSingleton(ModerationClock.Key, (provider, _) => provider.GetRequiredService<TimeProvider>());
        services.AddSingleton<IRoomLibrary, RoomLibrary>();
        services.AddScoped<IRoomEditor, RoomEditor>();
        services.AddScoped<IRoomPreviewer, RoomPreviewer>();
        services.AddScoped<IPlayerService, PlayerService>();
        services.AddScoped<IKeptGameService, KeptGameService>();
        services.AddScoped<IFriendService, FriendService>();
        services.AddScoped<IShopService, ShopService>();
        services.AddScoped<IHomeService, HomeService>();
        services.AddScoped<ILaneService, LaneService>();
        services.AddScoped<IModerationService, ModerationService>();
        services.AddScoped<IAddressBanService, AddressBanService>();
        services.AddScoped<IPlayerDirectory, PlayerDirectory>();
        services.AddScoped<IPlayerDeletion, PlayerDeletion>();
        services.AddScoped<IMuteService, MuteService>();
        services.AddScoped<IReportService, ReportService>();
        services.AddScoped<IForagingService, ForagingService>();
        services.AddScoped<IPetService, PetService>();
        services.AddScoped<ISeasonService, SeasonService>();
        services.AddScoped<IClubMusicService, ClubMusicService>();
        return services;
    }
}
