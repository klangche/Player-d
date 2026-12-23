using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>
/// Levels for one zone in the WebGUI: the zone volume, mute, the active
/// source, and one level per source and per speaker.
/// </summary>
public sealed record ZoneLevels
{
    public int Master { get; init; } = -12;
    public bool Muted { get; init; }
    public string Active { get; init; } = "dante";
    public Dictionary<string, MixerLevel>? Sources { get; init; } = new();
    public Dictionary<string, MixerLevel>? Speakers { get; init; } = new();
}

/// <summary>Zone levels saved in /config/levels.json.</summary>
public sealed record LevelsState
{
    public Dictionary<string, ZoneLevels>? Zones { get; init; } = new();
}

/// <summary>
/// Holds the WebGUI zone levels and saves them to a JSON file on the
/// zone volume, next to zone.json, dante.json and groups.json. The web
/// page reads them on load, so a reload keeps the levels and the
/// active source.
/// </summary>
public sealed class LevelsStore
{
    private static readonly HashSet<string> SourceKinds =
        new(MixerState.DefaultSources().Keys, StringComparer.OrdinalIgnoreCase);

    private readonly string _path;

    public LevelsStore(string path)
    {
        _path = path;
        Current = Load(path) ?? new LevelsState();
        if (!File.Exists(path))
        {
            Save(Current);
        }
    }

    public LevelsState Current { get; private set; }

    /// <summary>Replaces the state, clamps every level and saves it.</summary>
    public LevelsState Replace(LevelsState next)
    {
        var zones = new Dictionary<string, ZoneLevels>();
        foreach (var (key, value) in next.Zones ?? new Dictionary<string, ZoneLevels>())
        {
            var slug = key.Trim();
            if (slug.Length == 0 || value is null)
            {
                continue;
            }
            zones[slug] = new ZoneLevels
            {
                Master = MixerMath.ClampDb(value.Master),
                Muted = value.Muted,
                Active = CleanActive(value.Active),
                Sources = Clean(value.Sources),
                Speakers = Clean(value.Speakers),
            };
        }

        Current = new LevelsState { Zones = zones };
        Save(Current);
        return Current;
    }

    /// <summary>An unknown source falls back to the Dante input.</summary>
    private static string CleanActive(string? active)
    {
        var clean = (active ?? string.Empty).Trim();
        return SourceKinds.Contains(clean) ? clean.ToLowerInvariant() : "dante";
    }

    private static Dictionary<string, MixerLevel> Clean(Dictionary<string, MixerLevel>? levels) =>
        (levels ?? new Dictionary<string, MixerLevel>())
            .Where(item => !string.IsNullOrWhiteSpace(item.Key))
            .ToDictionary(
                item => item.Key.Trim(),
                item => new MixerLevel
                {
                    Level = MixerMath.ClampDb(item.Value?.Level ?? 0),
                    Muted = item.Value?.Muted ?? false,
                });

    private void Save(LevelsState state)
    {
        try
        {
            var directory = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory))
            {
                Directory.CreateDirectory(directory);
            }
            File.WriteAllText(_path, JsonSerializer.Serialize(state));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // The volume is not writable: keep the levels in memory.
        }
    }

    private static LevelsState? Load(string path)
    {
        try
        {
            if (!File.Exists(path))
            {
                return null;
            }
            var state = JsonSerializer.Deserialize<LevelsState>(File.ReadAllText(path));
            if (state is null)
            {
                return null;
            }
            return state with { Zones = state.Zones ?? new Dictionary<string, ZoneLevels>() };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }
}
