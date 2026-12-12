using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>
/// Linked zones (combined zones) live in the app. Any zones can join a
/// group with any name, each zone keeps its own level inside the group,
/// and every zone still works alone. State saves to a JSON file on the
/// zone volume, next to zone.json and dante.json.
/// </summary>
public sealed class GroupStore
{
    private readonly string _path;

    public GroupStore(string path)
    {
        _path = path;
        Current = Load(path) ?? Seed();
        if (!File.Exists(path))
        {
            Save(Current);
        }
    }

    public ZoneGroupState Current { get; private set; }

    /// <summary>Replace the whole state. Returns an error, or null when saved.</summary>
    public string? Replace(ZoneGroupState next)
    {
        var groups = (next.Groups ?? new List<ZoneGroup>())
            .Select(group => group with
            {
                Slug = (group.Slug ?? "").Trim(),
                Name = (group.Name ?? "").Trim(),
                Master = Math.Clamp(group.Master, 0, 100),
                Active = string.IsNullOrWhiteSpace(group.Active) ? "all" : group.Active,
                Sends = (group.Sends ?? new Dictionary<string, int>())
                    .ToDictionary(pair => pair.Key, pair => Math.Clamp(pair.Value, 0, 100)),
            })
            .ToList();

        if (groups.Any(group => group.Slug.Length == 0)) return "Linked zone slug is required.";
        if (groups.Any(group => group.Name.Length == 0)) return "Linked zone name is required.";
        if (groups.Select(group => group.Slug).Distinct(StringComparer.OrdinalIgnoreCase).Count() != groups.Count)
        {
            return "Linked zone slugs must be unique.";
        }

        var links = (next.Links ?? new List<ZoneLink>())
            .Select(link => link with
            {
                ZoneSlug = (link.ZoneSlug ?? "").Trim(),
                GroupSlug = (link.GroupSlug ?? "").Trim(),
            })
            .Where(link => link.ZoneSlug.Length > 0 && link.GroupSlug.Length > 0)
            .ToList();

        var slugs = groups.Select(group => group.Slug).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (links.Any(link => !slugs.Contains(link.GroupSlug)))
        {
            return "A zone links to a linked zone that does not exist.";
        }

        Update(new ZoneGroupState { Groups = groups, Links = links });
        return null;
    }

    /// <summary>
    /// The first-start seed: one "All zones" group and no links. The app
    /// does not know the other zones, so it seeds no zone levels here.
    /// </summary>
    private static ZoneGroupState Seed() => new()
    {
        Groups = new List<ZoneGroup>
        {
            new() { Slug = "all-zones", Name = "All zones", Master = 65, Muted = false, Active = "all", Sends = new Dictionary<string, int>() },
        },
        Links = new List<ZoneLink>(),
    };

    private void Update(ZoneGroupState next)
    {
        Current = next;
        Save(next);
    }

    private void Save(ZoneGroupState state)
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
            // The volume is not writable: keep the state in memory.
        }
    }

    private static ZoneGroupState? Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return null;
            var state = JsonSerializer.Deserialize<ZoneGroupState>(File.ReadAllText(path));
            if (state is null) return null;
            return state with { Groups = state.Groups ?? new List<ZoneGroup>(), Links = state.Links ?? new List<ZoneLink>() };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }
}

/// <summary>Linked zone state saved in /config/groups.json.</summary>
public sealed record ZoneGroupState
{
    public IReadOnlyList<ZoneGroup>? Groups { get; init; } = new List<ZoneGroup>();

    /// <summary>Which linked zone each zone belongs to.</summary>
    public IReadOnlyList<ZoneLink>? Links { get; init; } = new List<ZoneLink>();
}

/// <summary>One named combined zone. Sends hold the level per member zone.</summary>
public sealed record ZoneGroup
{
    public string Slug { get; init; } = "";
    public string Name { get; init; } = "";
    public int Master { get; init; } = 70;
    public bool Muted { get; init; }
    public string Active { get; init; } = "all";
    public IReadOnlyDictionary<string, int>? Sends { get; init; } = new Dictionary<string, int>();
}

/// <summary>A zone in a linked zone. The zone keeps working alone.</summary>
public sealed record ZoneLink
{
    public string ZoneSlug { get; init; } = "";
    public string GroupSlug { get; init; } = "";
}
