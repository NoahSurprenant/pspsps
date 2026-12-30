using System.Globalization;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Application.Moderation;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;
using Pspsps.Domain.Shop;

namespace Pspsps.Application.Players;

internal sealed class PlayerService(
    IApplicationDbContext db, TimeProvider time, Random random, IAdmins admins, IChatFilterProvider chatFilters)
    : IPlayerService
{
    /// <summary>How many times a link, or a rename, is done again when the player's coins changed as it was saved.</summary>
    private const int LinkAttempts = 5;

    public async Task<PlayerProfile> SignInWithLoginAsync(
        LoginProvider provider, string providerKey, string? profileName, CancellationToken cancellationToken)
    {
        var existing = await OwnerAsync(provider, providerKey, cancellationToken);
        if (existing is not null)
        {
            return existing;
        }

        var name = DisplayNameRules.FromProfile(profileName, fallback: RandomCatName());
        var player = Player.CreateWithLogin(provider, providerKey, name, RandomFur(), time.GetUtcNow());
        db.Players.Add(player);
        var home = Home.OfNewCat(player.Id);
        db.Homes.Add(home);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException saving) when (db.IsUniqueViolation(saving))
        {
            // Another request gave the login a cat (a guest linking it, a sign-in in another browser) since the check
            // above: that cat is the one this login plays.
            db.Forget(home);
            db.Forget(player);
            var winner = await OwnerAsync(provider, providerKey, cancellationToken);
            if (winner is null)
            {
                throw;
            }

            return winner;
        }

        return PlayerProfile.From(player);
    }

    // Coins are a concurrency token (a purchase must not spend coins that are gone): a link whose save finds them changed
    // meanwhile (a catch paid as the guest saves their cat) is refused by the database, and simply done again.
    public async Task<LinkLoginOutcome> LinkLoginAsync(
        Guid playerId, LoginProvider provider, string providerKey, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await LinkOnceAsync(playerId, provider, providerKey, cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                // Forgotten already: the next try reads the player again.
                if (attempt == LinkAttempts)
                {
                    return LinkLoginOutcome.Busy;
                }
            }
        }
    }

    private async Task<LinkLoginOutcome> LinkOnceAsync(
        Guid playerId, LoginProvider provider, string providerKey, CancellationToken cancellationToken)
    {
        if (await OwnerIdAsync(provider, providerKey, cancellationToken) is { } owner)
        {
            return owner == playerId ? LinkLoginOutcome.Linked : LinkLoginOutcome.TakenByAnotherPlayer;
        }

        var player = await db.Players.FirstOrDefaultAsync(p => p.Id == playerId, cancellationToken);
        if (player is null)
        {
            return LinkLoginOutcome.PlayerNotFound;
        }

        if (player.HasLoginFrom(provider))
        {
            return LinkLoginOutcome.Refused;
        }

        try
        {
            player.LinkLogin(provider, providerKey, time.GetUtcNow());
        }
        catch (DomainException)
        {
            return LinkLoginOutcome.InvalidLogin;
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.Forget(player);
            throw;
        }
        catch (DbUpdateException saving) when (db.IsUniqueViolation(saving))
        {
            // Another request got there first: the same link (Linked), this login for another cat (taken), or another
            // login from this provider for this cat (the database's one-per-provider index: refused).
            db.Forget(player);
            return await OwnerIdAsync(provider, providerKey, cancellationToken) switch
            {
                { } winner when winner == playerId => LinkLoginOutcome.Linked,
                not null => LinkLoginOutcome.TakenByAnotherPlayer,
                null => LinkLoginOutcome.Refused,
            };
        }

        return LinkLoginOutcome.Linked;
    }

    public async Task SignedInAsync(
        Guid playerId, LoginProvider provider, string? name, string? email, CancellationToken cancellationToken)
    {
        for (var attempt = 1; attempt <= LinkAttempts; attempt++)
        {
            var player = await db.Players.FirstOrDefaultAsync(p => p.Id == playerId, cancellationToken);
            if (player is null || !player.HasLoginFrom(provider))
            {
                return;
            }

            player.SignedInWith(provider, name, email, time.GetUtcNow());
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return;
            }
            catch (DbUpdateConcurrencyException)
            {
                // Coins or clothes changed as it was saved: read and done again.
                db.Forget(player);
            }
        }
    }

    // One statement, whoever they are: another save of a player (a purchase, a rename) is never refused because of it.
    public async Task SeenAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken cancellationToken)
    {
        if (playerIds.Count == 0)
        {
            return;
        }

        var now = time.GetUtcNow();
        var before = now - Player.SeenEvery;
        await db.Players
            .Where(p => playerIds.Contains(p.Id) && (p.LastSeen == null || p.LastSeen <= before))
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.LastSeen, now), cancellationToken);
    }

    public async Task<PlayerProfile> CreateGuestAsync(CancellationToken cancellationToken)
    {
        var player = Player.CreateGuest(RandomCatName(), RandomFur(), time.GetUtcNow());
        db.Players.Add(player);
        db.Homes.Add(Home.OfNewCat(player.Id));
        await db.SaveChangesAsync(cancellationToken);
        return PlayerProfile.From(player);
    }

    public Task<Guid?> FindByLoginAsync(LoginProvider provider, string providerKey, CancellationToken cancellationToken) =>
        OwnerIdAsync(provider, providerKey, cancellationToken);

    public async Task<PlayerProfile?> FindAsync(Guid playerId, CancellationToken cancellationToken)
    {
        return await db.Players.Where(p => p.Id == playerId).Select(Profile).FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<DojoRecord> DojoRecordAsync(Guid playerId, CancellationToken cancellationToken) =>
        await db.Players.Where(p => p.Id == playerId).Select(p => new DojoRecord(p.DuelWins, p.IsNinja))
            .FirstOrDefaultAsync(cancellationToken)
        ?? throw new DomainException("Your cat wasn't found. Sign in again.");

    // One statement, as an earning is: two duels won at once both count.
    public async Task<DojoRecord> WinDuelAsync(Guid playerId, bool overSensei, CancellationToken cancellationToken)
    {
        await db.Players
            .Where(p => p.Id == playerId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(p => p.DuelWins, p => p.DuelWins + 1).SetProperty(p => p.IsNinja, p => p.IsNinja || overSensei),
                cancellationToken);
        return await DojoRecordAsync(playerId, cancellationToken);
    }

    public async Task<FireRecord> FireRecordAsync(Guid playerId, CancellationToken cancellationToken) =>
        await db.Players.Where(p => p.Id == playerId).Select(p => new FireRecord(p.FireWins, p.IsNinja, p.FireSuitXp, p.HasFireGem))
            .FirstOrDefaultAsync(cancellationToken)
        ?? throw new DomainException("Your cat wasn't found. Sign in again.");

    // One statement, as a duel's win is: two games won at once both count. As Player.PlaceAtFireStones counts it: a win and
    // the winner's experience toward the fire suit for a table of <cats>, never past a whole suit.
    public async Task<FireRecord> WinFireAsync(Guid playerId, int cats, CancellationToken cancellationToken)
    {
        await db.Players
            .Where(p => p.Id == playerId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(p => p.FireWins, p => p.FireWins + 1)
                    .SetProperty(p => p.FireSuitXp, SuitPointsPlus(FireSuit.PointsFor(cats, 1))),
                cancellationToken);
        return await FireRecordAsync(playerId, cancellationToken);
    }

    // One statement too: a place's experience toward the fire suit for a table of <cats> (Player.PlaceAtFireStones), no win.
    public async Task<FireRecord> PlaceInFireAsync(Guid playerId, int place, int cats, CancellationToken cancellationToken)
    {
        await db.Players
            .Where(p => p.Id == playerId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(p => p.FireSuitXp, SuitPointsPlus(FireSuit.PointsFor(cats, place))),
                cancellationToken);
        return await FireRecordAsync(playerId, cancellationToken);
    }

    // The fire suit's experience plus <points>, as the database adds them (FireSuit.Add): never past the whole suit.
    private static Expression<Func<Player, int>> SuitPointsPlus(int points)
    {
        var full = FireSuit.Full;
        return p => p.FireSuitXp + points > full ? full : p.FireSuitXp + points;
    }

    public async Task<WaterRecord> WaterRecordAsync(Guid playerId, CancellationToken cancellationToken) =>
        await db.Players.Where(p => p.Id == playerId).Select(p => new WaterRecord(p.WaterWins, p.IsNinja, p.WaterSuitXp, p.HasWaterGem))
            .FirstOrDefaultAsync(cancellationToken)
        ?? throw new DomainException("Your cat wasn't found. Sign in again.");

    // One statement, as a duel's win is: two races ending at once both count. As Player.PlaceAtCascadeRun counts it: a win
    // for the winner, and the place's experience toward the water suit (by the race's size, five eighths for a cat swept
    // off), never past a whole suit.
    public async Task<WaterRecord> PlaceInWaterAsync(Guid playerId, int place, int cats, bool swept, CancellationToken cancellationToken)
    {
        var won = place == 1 ? 1 : 0;
        var points = WaterSuit.PointsFor(cats, place, swept);
        var full = WaterSuit.Full;
        await db.Players
            .Where(p => p.Id == playerId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(p => p.WaterWins, p => p.WaterWins + won)
                    .SetProperty(
                        p => p.WaterSuitXp,
                        p => p.WaterSuitXp + points > full ? full : p.WaterSuitXp + points),
                cancellationToken);
        return await WaterRecordAsync(playerId, cancellationToken);
    }

    public async Task<SnowRecord> SnowRecordAsync(Guid playerId, CancellationToken cancellationToken) =>
        await db.Players.Where(p => p.Id == playerId).Select(p => new SnowRecord(p.SnowWins, p.IsNinja, p.SnowXp, p.SnowRank, p.HasSnowGem, p.Coins))
            .FirstOrDefaultAsync(cancellationToken)
        ?? throw new DomainException("Your cat wasn't found. Sign in again.");

    // One statement, as a duel's win is: two games ending at once both count. As Player.PlayAtSummitSiege counts it: a win when
    // won, the rounds' experience on the snow track, never past the top, never less than the wins are worth
    // (SnowSuit.AtLeastForWins: a win a server from before the track counted without experience is made up here), and the
    // level that reaches, worked out in the same statement from the same sum (every SET reads the row as it was).
    public Task<SnowRecord> PlaySnowAsync(Guid playerId, int rounds, bool won, CancellationToken cancellationToken) =>
        GainSnowAsync(playerId, SnowSuit.ExperienceFor(rounds), won, cancellationToken);

    // As PlaySnowAsync, for a fight against Tusk: its experience (Player.FightTusk).
    public Task<SnowRecord> PlayTuskAsync(Guid playerId, int experience, bool won, CancellationToken cancellationToken) =>
        GainSnowAsync(playerId, Math.Max(0, experience), won, cancellationToken);

    private async Task<SnowRecord> GainSnowAsync(Guid playerId, int experience, bool won, CancellationToken cancellationToken)
    {
        var wins = won ? 1 : 0;
        var xp = SnowXpAfter(experience, wins);
        await db.Players
            .Where(p => p.Id == playerId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(p => p.SnowWins, p => p.SnowWins + wins)
                    .SetProperty(p => p.SnowXp, xp)
                    .SetProperty(p => p.SnowRank, LevelReachedBy(xp)),
                cancellationToken);
        return await SnowRecordAsync(playerId, cancellationToken);
    }

    // The snow track's experience plus <more> and <wins> more wins, as the database works it out (SnowSuit.Add, then
    // SnowSuit.AtLeastForWins).
    private static Expression<Func<Player, int>> SnowXpAfter(int more, int wins)
    {
        var full = SnowSuit.Full;
        var perWin = SnowSuit.ExperienceFor(SummitSiege.Rounds);
        return p => (p.SnowXp + more > full ? full : p.SnowXp + more) > ((p.SnowWins + wins) * perWin > full ? full : (p.SnowWins + wins) * perWin)
            ? (p.SnowXp + more > full ? full : p.SnowXp + more)
            : ((p.SnowWins + wins) * perWin > full ? full : (p.SnowWins + wins) * perWin);
    }

    // The level <xp> reaches (SnowSuit.LevelOf), as the database works it out: the highest whose experience it reaches.
    private static Expression<Func<Player, int>> LevelReachedBy(Expression<Func<Player, int>> xp)
    {
        Expression level = Expression.Constant(0);
        for (var each = 1; each <= SnowSuit.TopLevel; each++)
        {
            level = Expression.Condition(Expression.GreaterThanOrEqual(xp.Body, Expression.Constant(SnowSuit.ExperienceAt(each))), Expression.Constant(each), level);
        }

        return Expression.Lambda<Func<Player, int>>(level, xp.Parameters);
    }

    // One statement adds the earning (coins = coins + n): two earnings at once (a tab replaced while its reel is paid, a
    // new tab on another pod) both count, and other saves of the player (a link, a rename) aren't refused because of it.
    public async Task PayAsync(Guid playerId, int coins, CancellationToken cancellationToken)
    {
        var earning = Player.Earning(coins);
        var paid = await db.Players
            .Where(p => p.Id == playerId)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.Coins, p => p.Coins + earning), cancellationToken);
        if (paid == 0)
        {
            throw new DomainException("Your cat wasn't found. Sign in again.");
        }
    }

    public async Task<PlayerProfile> EarnCoinsAsync(Guid playerId, int coins, CancellationToken cancellationToken)
    {
        await PayAsync(playerId, coins, cancellationToken);
        // The total as saved now: with any other earning that landed meanwhile.
        return await FindAsync(playerId, cancellationToken)
            ?? throw new DomainException("Your cat wasn't found. Sign in again.");
    }

    // Two changes at once (another tab's catch or purchase changing Coins or OutfitVersion, both concurrency tokens) are
    // decided one after the other, each read and checked against the rules again, not simply retried blind.
    public async Task<PlayerProfile> RenameAsync(Guid playerId, string displayName, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            var player = await db.Players.FirstOrDefaultAsync(p => p.Id == playerId, cancellationToken)
                ?? throw new DomainException("Your cat wasn't found. Sign in again.");
            if (admins.Current.Contains(playerId))
            {
                player.RenameByAdmin(displayName, chatFilters.Current);
            }
            else
            {
                player.Rename(displayName, chatFilters.Current, time.GetUtcNow());
            }

            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return PlayerProfile.From(player);
            }
            catch (DbUpdateConcurrencyException)
            {
                db.Forget(player);
                if (attempt == LinkAttempts)
                {
                    throw new DomainException("That changed just now. Try again.");
                }
            }
        }
    }

    /// <summary>The player (at most one) who signs in with this login.</summary>
    private IQueryable<Player> Owning(LoginProvider provider, string providerKey) =>
        db.Players.Where(p => p.Logins.Any(l => l.Provider == provider && l.ProviderKey == providerKey));

    private Task<PlayerProfile?> OwnerAsync(
        LoginProvider provider, string providerKey, CancellationToken cancellationToken) =>
        Owning(provider, providerKey).Select(Profile).FirstOrDefaultAsync(cancellationToken);

    // A player as shown, read on its own: loading the whole aggregate would read every login and item it has as well.
    private static readonly Expression<Func<Player, PlayerProfile>> Profile = p => new PlayerProfile(
        p.Id, p.DisplayName, p.FurColor, p.Coins, p.IsGuest, p.Hat, p.Collar, p.OutfitVersion, p.IsNinja, p.Feet, p.Body, p.Face,
        Player.GemsOf(p.HasFireGem, p.HasWaterGem, p.HasSnowGem), p.Hand,
        p.Pets.Where(pet => pet.Id == p.WalkingPetId).Select(pet => new PetTag(pet.Id, pet.Colour, pet.Name, pet.Hat)).FirstOrDefault());

    private Task<Guid?> OwnerIdAsync(LoginProvider provider, string providerKey, CancellationToken cancellationToken) =>
        Owning(provider, providerKey).Select(p => (Guid?)p.Id).FirstOrDefaultAsync(cancellationToken);

    private string RandomCatName() =>
        "Kitty " + random.Next(1000, 10000).ToString(CultureInfo.InvariantCulture);

    // One of the plain coats, which every cat has: never a two-coloured one, which is bought.
    private FurColor RandomFur()
    {
        var colors = ShopCatalog.PlainFurs;
        return colors[random.Next(colors.Count)];
    }
}
