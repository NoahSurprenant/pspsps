namespace Pspsps.Domain.Weather;

/// <summary>
/// The weather of one world, the same for every cat in it: clear spells, each followed by a wet one, then clear again.
/// Outside winter the wet spell is a shower, or one time in <see cref="StormOneIn"/> a thunderstorm; in winter it is
/// snowfall. Every odd and length is here (<see cref="Lasts"/>): clear 10 to 25 minutes, a shower 3 to 6, a storm 4 to 7,
/// snowfall 4 to 8, each drawn evenly to the second, so a world is clear about four fifths of the time.
/// </summary>
public static class WeatherSchedule
{
    /// <summary>One wet spell in this many, outside winter, is a thunderstorm; the others are showers.</summary>
    public const int StormOneIn = 4;

    /// <summary>The longest a clear spell lasts (and the first spell of a world, which is clear, lasts a minute up to this).</summary>
    public static readonly TimeSpan ClearLongest = TimeSpan.FromMinutes(25);

    /// <summary>What an admin starting snow outside winter is told.</summary>
    public const string SnowOnlyInWinter = "It only snows in winter.";

    /// <summary>What an admin starting a shower or a storm in winter is told.</summary>
    public const string NoRainInWinter = "In winter it snows instead of raining.";

    /// <summary>What an admin starting any weather in a world where it is always summer is told.</summary>
    public const string NoneWhereAlwaysSummer = "It is always summer in this world, under clear skies: no weather starts here.";

    private static readonly Dictionary<WeatherKind, (TimeSpan Shortest, TimeSpan Longest)> Lengths = new()
    {
        [WeatherKind.Clear] = (TimeSpan.FromMinutes(10), ClearLongest),
        [WeatherKind.Rain] = (TimeSpan.FromMinutes(3), TimeSpan.FromMinutes(6)),
        [WeatherKind.Storm] = (TimeSpan.FromMinutes(4), TimeSpan.FromMinutes(7)),
        [WeatherKind.Snow] = (TimeSpan.FromMinutes(4), TimeSpan.FromMinutes(8)),
    };

    private static readonly Dictionary<string, WeatherKind> Names = new(StringComparer.Ordinal)
    {
        ["clear"] = WeatherKind.Clear,
        ["rain"] = WeatherKind.Rain,
        ["storm"] = WeatherKind.Storm,
        ["snow"] = WeatherKind.Snow,
    };

    /// <summary>The shortest and longest a spell of <paramref name="kind"/> lasts.</summary>
    public static (TimeSpan Shortest, TimeSpan Longest) Lasts(WeatherKind kind) => Lengths[kind];

    /// <summary>The weather's name, as the browser gets it.</summary>
    public static string NameOf(WeatherKind kind) => Names.First(pair => pair.Value == kind).Key;

    /// <summary>The weather called <paramref name="name"/> ("clear", "rain", "storm" or "snow").</summary>
    public static WeatherKind KindNamed(string name) =>
        name is not null && Names.TryGetValue(name, out var kind) ? kind : throw new DomainException($"There's no weather called '{name}'.");

    /// <summary>Whether weather of <paramref name="kind"/> belongs to the season: snow in winter only, rain and storms outside it.</summary>
    public static bool Fits(WeatherKind kind, bool winter) => kind switch
    {
        WeatherKind.Snow => winter,
        WeatherKind.Rain or WeatherKind.Storm => !winter,
        _ => true,
    };

    /// <summary>A world's first weather, from <paramref name="now"/>: clear, for a minute up to <see cref="ClearLongest"/>.</summary>
    public static WeatherSpell First(DateTimeOffset now, Random random)
    {
        ArgumentNullException.ThrowIfNull(random);
        return Spell(WeatherKind.Clear, now, (TimeSpan.FromMinutes(1), ClearLongest), random);
    }

    /// <summary>
    /// The weather at <paramref name="now"/> after <paramref name="current"/>: the same until it ends, then the next spell
    /// from <paramref name="now"/>; weather of the other season (the season turned, or an admin turned it) clears at once.
    /// </summary>
    public static WeatherSpell Next(WeatherSpell current, DateTimeOffset now, bool winter, Random random)
    {
        ArgumentNullException.ThrowIfNull(current);
        ArgumentNullException.ThrowIfNull(random);
        if (!Fits(current.Kind, winter))
        {
            return Spell(WeatherKind.Clear, now, Lengths[WeatherKind.Clear], random);
        }

        if (!current.IsOver(now))
        {
            return current;
        }

        var next = current.Kind == WeatherKind.Clear ? Wet(winter, random) : WeatherKind.Clear;
        return Spell(next, now, Lengths[next], random);
    }

    /// <summary>
    /// Weather an admin starts at <paramref name="now"/> (to see it), lasting as such a spell lasts: only weather of the
    /// season; clear stops whatever falls.
    /// </summary>
    public static WeatherSpell Begin(WeatherKind kind, DateTimeOffset now, bool winter, Random random)
    {
        ArgumentNullException.ThrowIfNull(random);
        if (!Fits(kind, winter))
        {
            throw new DomainException(kind == WeatherKind.Snow ? SnowOnlyInWinter : NoRainInWinter);
        }

        return Spell(kind, now, Lengths.TryGetValue(kind, out var lasts) ? lasts : throw new DomainException("That isn't weather."), random);
    }

    private static WeatherKind Wet(bool winter, Random random)
    {
        if (winter)
        {
            return WeatherKind.Snow;
        }

        return random.Next(StormOneIn) == 0 ? WeatherKind.Storm : WeatherKind.Rain;
    }

    private static WeatherSpell Spell(WeatherKind kind, DateTimeOffset now, (TimeSpan Shortest, TimeSpan Longest) lasts, Random random)
    {
        var seconds = (int)(lasts.Longest - lasts.Shortest).TotalSeconds;
        var length = lasts.Shortest + TimeSpan.FromSeconds(random.Next(seconds + 1));
        return new WeatherSpell(kind, now, now + length, random.Next());
    }
}
