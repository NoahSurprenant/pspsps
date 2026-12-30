using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Tours;

/// <summary>
/// What a tour guide says about each room of the island when it gives a tour there (<see cref="LineFor"/>):
/// one line a room, by the room's ID, said in the room's chat like any line (so no longer than a chat line). A room without
/// one (a home, or a room newer than these lines) has no tour.
/// </summary>
public static class TourLines
{
    /// <summary>Every room's line, by room ID.</summary>
    public static IReadOnlyDictionary<string, string> All { get; } = new Dictionary<string, string>
    {
        ["town-square"] = "Welcome to Town Square! The Cat Café, the Night Club and the Cat Shop open off it. The map board shows the way.",
        ["cafe"] = "This is the Cat Café. Play the piano, sit with a juice, or help unload the catnip truck for coins.",
        ["book-room"] = "The Book Room, through the café's side door. Play Paw Four at the game tables, or browse the shelves.",
        ["shop"] = "The Cat Shop! Buy hats, collars and furs from the catalogue, and try on an outfit at the mirror.",
        ["night-club"] = "The Night Club! Put on a track at the DJ booth to light up the dance floor, or go up to the Dance Lounge.",
        ["dance-lounge"] = "The Dance Lounge, above the Night Club. Sink into a wing chair, or watch the big televisions over the arcade cabinets.",
        ["plaza"] = "The Plaza: the Pet Shop, the Hotel, the Mall and the Pizza Parlor are all here, and a manhole leads down to the pool.",
        ["cat-homes-lane"] = "Cat Homes Lane: cats who let anyone in have their houses here. Lit windows mean somebody is home. Take a rod to the pond at the bottom.",
        ["cat-homes-hollow"] = "Cat Homes Hollow, the quiet end of the lane. More houses, a fountain, and lawns to have a picnic on.",
        ["pet-shop"] = "The Pet Shop. Adopt a frog at the stand, and buy its food from the machine.",
        ["pet-park"] = "The Pet Park, where frogs come to play. Pick the mushrooms by the bushes, and take your frog for a walk.",
        ["hotel"] = "The Hotel. Walk your frog in for a snack or a nap, then ride the elevator to the spa or the roof.",
        ["hotel-spa"] = "The Hotel Spa. Frogs work out on the step boards and treadmills, and get groomed across the aisle. Mind the bubbles!",
        ["hotel-roof"] = "The Hotel Roof, high over the Plaza. Your frog can eat, nap, wash in the pool or play at the DJ table.",
        ["mall"] = "The Mall. Buy furniture for your home from the catalogue, then ride the escalator to the upper level.",
        ["mall-upper"] = "The Mall's upper level: boutiques, a toy shelf and a juice kiosk. The escalator goes back down to the hall.",
        ["pizza-parlor"] = "The Pizza Parlor. Make pizzas at the belt in the kitchen to earn coins.",
        ["underground-pool"] = "The Underground Pool, down the Plaza's manhole. Cool off by the water and lounge on a towel bench.",
        ["fort"] = "The Fort. Throw water balloons at the targets and watch them rock on their springs!",
        ["ice-rink"] = "The Soccer Pitch. Walk into the ball to kick it, and try to score in a net!",
        ["dock"] = "The Dock. Ride a tube behind the speedboat for coins, or head north to Peakside Village.",
        ["beach"] = "The Beach. Visit the lighthouse, pick mushrooms by the path, or walk north to Scratching Peaks.",
        ["lighthouse-inside"] = "Inside the Lighthouse there's a stage for a band. Climb the big staircase to the Beacon at the top.",
        ["lighthouse-beacon"] = "The Beacon, at the top of the lighthouse. Its great lantern lights the way for boats at sea.",
        ["peakside-village"] = "Peakside Village! Take the tour guide quiz at this booth, warm up in the Lodge, or climb to Scratching Peaks.",
        ["peakside-lodge"] = "The Peakside Lodge. Warm up by the fireplace, take a rod to fish, or go up the stairs to the Lodge Loft.",
        ["lodge-loft"] = "The Lodge Loft, up under the roof. Play Paw Four at the game table among the old boxes and trunks.",
        ["peakside-phones"] = "Peakside Phones. Some say the phone booth here hides a secret way down...",
        ["agents-command"] = "The Agents' Command Room, hidden under the island. Play Paw Four at the briefing table, and ride the tube back up.",
        ["wildpaw-glade"] = "The Wildpaw Glade, through the arch behind the village. Play Paw Four at the feast table up on the rocks.",
        ["scratching-peaks"] = "Scratching Peaks, the top of the island. Race other cats down the four runs of the alpine slide!",
        ["forest"] = "The Forest. Pick mushrooms, then follow the paths east to Sunny Cove or north to the Mine Shack.",
        ["cove"] = "Sunny Cove. Go surfing from the surf spot, look through the binoculars, or fish off the shore.",
        ["mine"] = "The Mine Shack. Throw water balloons into the tank to water the garden, then head down to the Old Tunnels.",
        ["mine-tunnels"] = "The Old Tunnels. Hop in the mine cart for a fast ride, and earn coins on the way.",
        ["boiler-room"] = "The Boiler Room keeps the town warm. Warm your paws at the big red boiler, and take the ladder up to the Night Club.",
        ["dojo-courtyard"] = "The Dojo Courtyard, a quiet garden before the Dojo. Ninjas cross the footbridge to the Frost Pavilion.",
        ["dojo"] = "The Dojo. Duel other cats with cards to earn your belts, then beat the Sensei to become a ninja.",
        ["fire-dojo"] = "Ember Hall, the fire dojo. Play Fire Stones with two, three or four cats to earn the fire suit.",
        ["water-dojo"] = "Cascade Hall, the water dojo. Race other cats at Cascade Run to earn the water suit.",
        ["snow-dojo"] = "The Frost Pavilion, the snow dojo. Team up at Summit Siege to earn the snow suit.",
        ["tusk-cave"] = "The Ice Cave, where Tusk waits. Only cats holding the snow gem team up here to fight him.",
    };

    /// <summary>How long a cat waits between tours: a tour line is long, and the room's chat is everyone's.</summary>
    public static TimeSpan Cooldown { get; } = TimeSpan.FromSeconds(10);

    /// <summary>What a cat giving a tour again too soon is told.</summary>
    public const string TooSoon = "Not so fast: one tour every ten seconds.";

    /// <summary>
    /// What a cat wearing <paramref name="hat"/> says giving a tour of the room <paramref name="roomId"/>: only in the tour
    /// guide hat, and only in a room with a tour (none in a home, or in a room without a line).
    /// </summary>
    public static string LineFor(string? hat, string? roomId)
    {
        if (hat != ShopCatalog.TourGuideHatId)
        {
            throw new DomainException("Put on your tour guide hat to give a tour.");
        }

        return For(roomId) ?? throw new DomainException("There's no tour of this place.");
    }

    /// <summary>The tour line for the room <paramref name="roomId"/>; null for a place without one.</summary>
    public static string? For(string? roomId) => roomId is not null && All.TryGetValue(roomId, out var line) ? line : null;
}
