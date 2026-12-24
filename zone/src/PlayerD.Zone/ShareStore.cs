using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>What one zone address offers without a sign-in. All off = sign-in needed.</summary>
public sealed record ZoneShare
{
    /// <summary>The page opens without a sign-in: zone name and now playing.</summary>
    public bool Open { get; init; }
    /// <summary>Zone volume and mute.</summary>
    public bool Volume { get; init; }
    /// <summary>Source levels (Spotify, AirPlay). Not used for linked zones.</summary>
    public bool Sources { get; init; }
    /// <summary>Speaker levels. Not used for linked zones.</summary>
    public bool Speakers { get; init; }
}

/// <summary>Holds the no-sign-in settings per link (z/&lt;slug&gt; or g/&lt;slug&gt;) in share.json.</summary>
public sealed class ShareStore
{
    private readonly string _path;
    private readonly object _gate = new();
    private Dictionary<string, ZoneShare> _zones;

    public ShareStore(string path)
    {
        _path = path;
        _zones = Load(path);
    }

    public IReadOnlyDictionary<string, ZoneShare> All
    {
        get { lock (_gate) return new Dictionary<string, ZoneShare>(_zones); }
    }

    public ZoneShare For(string slug)
    {
        lock (_gate) return _zones.GetValueOrDefault(slug) ?? new ZoneShare();
    }

    /// <summary>Saves one address. A closed one is removed: closed is the default.</summary>
    public ZoneShare Set(string slug, ZoneShare share)
    {
        var clean = share.Open ? share : new ZoneShare();
        lock (_gate)
        {
            if (clean.Open) _zones[slug] = clean;
            else _zones.Remove(slug);
            Save();
        }
        return clean;
    }

    /// <summary>Drops removed zones, so a new zone with an old name starts closed.</summary>
    public void Keep(IEnumerable<string> slugs)
    {
        var keep = slugs.ToHashSet(StringComparer.OrdinalIgnoreCase);
        lock (_gate)
        {
            var gone = _zones.Keys.Where(key => !keep.Contains(key)).ToList();
            if (gone.Count == 0) return;
            foreach (var key in gone) _zones.Remove(key);
            Save();
        }
    }

    private void Save()
    {
        try
        {
            var directory = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
            File.WriteAllText(_path, JsonSerializer.Serialize(_zones));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // The volume is not writable: keep the settings in memory.
        }
    }

    private static Dictionary<string, ZoneShare> Load(string path)
    {
        var zones = new Dictionary<string, ZoneShare>(StringComparer.OrdinalIgnoreCase);
        try
        {
            if (!File.Exists(path)) return zones;
            foreach (var (key, value) in JsonSerializer.Deserialize<Dictionary<string, ZoneShare>>(File.ReadAllText(path)) ?? new())
            {
                if (value is not null) zones[key] = value;
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            // Unreadable file: everything stays closed.
        }
        return zones;
    }
}
