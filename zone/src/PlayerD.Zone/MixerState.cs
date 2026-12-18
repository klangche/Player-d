using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>One source or speaker level: whole dB and a mute flag.</summary>
public sealed record MixerLevel
{
    public int Level { get; init; }
    public bool Muted { get; init; }
}

/// <summary>
/// One crosspoint in the Dante matrix: a Dante input channel (RX) feeds
/// one speaker output channel (TX). Channels are 1-based, 1..256. The
/// level is an attenuation in dB; the zone max caps the applied gain.
/// </summary>
public sealed record MixerRoute
{
    public int Input { get; init; }
    public int Output { get; init; }
    public int Level { get; init; }
    public bool Muted { get; init; }
}

/// <summary>Mixer levels and the Dante matrix saved in /config/mixer.json.</summary>
public sealed record MixerState
{
    public int Master { get; init; } = -12;
    public bool Muted { get; init; }
    public Dictionary<string, MixerLevel> Sources { get; init; } = DefaultSources();
    public Dictionary<string, MixerLevel> Speakers { get; init; } = new();
    /// <summary>Dante RX input channel → TX speaker output channel routes.</summary>
    public List<MixerRoute> Matrix { get; init; } = new();

    public static Dictionary<string, MixerLevel> DefaultSources() => new()
    {
        ["dante"] = new MixerLevel { Level = -12 },
        ["spotify"] = new MixerLevel { Level = -18 },
        ["airplay"] = new MixerLevel { Level = -18 },
        ["tidal"] = new MixerLevel { Level = -18 },
        ["all"] = new MixerLevel { Level = -18 },
    };

    public MixerLevel Source(string kind) =>
        Sources.TryGetValue(kind, out var level) ? level : new MixerLevel { Level = -18 };

    public MixerLevel Speaker(string id) =>
        Speakers.TryGetValue(id, out var level) ? level : new MixerLevel { Level = 0 };
}

/// <summary>
/// Holds the mixer levels and saves them to a JSON file on the zone
/// volume. The audio thread reads <see cref="Current"/>; the web API
/// replaces it.
/// </summary>
public sealed class MixerStore
{
    private readonly string _path;
    private readonly object _gate = new();

    public MixerStore(string path)
    {
        _path = path;
        Current = Normalize(Load(path) ?? new MixerState());
        if (!File.Exists(path))
        {
            Save(Current);
        }
    }

    public MixerState Current { get; private set; }

    /// <summary>Replaces the state, clamps every level and saves it.</summary>
    public MixerState Replace(MixerState next)
    {
        var clean = new MixerState
        {
            Master = MixerMath.ClampDb(next.Master),
            Muted = next.Muted,
            Sources = Clean(next.Sources),
            Speakers = Clean(next.Speakers),
            Matrix = CleanMatrix(next.Matrix),
        };
        lock (_gate)
        {
            Current = clean;
            Save(clean);
        }
        return clean;
    }

    private static MixerState Normalize(MixerState state) => new()
    {
        Master = MixerMath.ClampDb(state.Master),
        Muted = state.Muted,
        Sources = state.Sources ?? MixerState.DefaultSources(),
        Speakers = state.Speakers ?? new Dictionary<string, MixerLevel>(),
        Matrix = CleanMatrix(state.Matrix),
    };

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

    /// <summary>
    /// Keeps routes inside 1..256, clamps their level, drops repeats of
    /// the same input and output (the last one wins) and sorts them.
    /// </summary>
    private static List<MixerRoute> CleanMatrix(IEnumerable<MixerRoute>? routes) =>
        (routes ?? Enumerable.Empty<MixerRoute>())
            .OfType<MixerRoute>()
            .Where(route => route.Input is >= 1 and <= 256 && route.Output is >= 1 and <= 256)
            .GroupBy(route => (route.Input, route.Output))
            .Select(group => group.Last())
            .Select(route => new MixerRoute
            {
                Input = route.Input,
                Output = route.Output,
                Level = MixerMath.ClampDb(route.Level),
                Muted = route.Muted,
            })
            .OrderBy(route => route.Input)
            .ThenBy(route => route.Output)
            .ToList();

    private void Save(MixerState state)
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

    private static MixerState? Load(string path)
    {
        try
        {
            if (!File.Exists(path))
            {
                return null;
            }
            return JsonSerializer.Deserialize<MixerState>(File.ReadAllText(path));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }
}
