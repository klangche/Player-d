using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>One zone with its place in the building: building, floor, room, map and link direction.</summary>
public sealed record PlaceZone
{
    public string Slug { get; init; } = "";
    public string Building { get; init; } = "";
    public string Floor { get; init; } = "";
    public string Room { get; init; } = "";
    public string Zone { get; init; } = "";
    /// <summary>File name of the room map in the maps folder. Empty = no map.</summary>
    public string Map { get; init; } = "";
    /// <summary>Where the next linked zone sits: north, south, east or west.</summary>
    public string Direction { get; init; } = "east";
    /// <summary>Position on the floor plan in percent (0..100). Null = auto place.</summary>
    public double? X { get; init; }
    public double? Y { get; init; }
}

/// <summary>One floor plan image for a building and floor.</summary>
public sealed record FloorPlan
{
    public string Building { get; init; } = "";
    public string Floor { get; init; } = "";
    public string Map { get; init; } = "";
}

/// <summary>Saved site layout in places.json.</summary>
public sealed record PlaceState
{
    public IReadOnlyList<PlaceZone>? Zones { get; init; } = new List<PlaceZone>();
    public IReadOnlyList<FloorPlan>? Plans { get; init; } = new List<FloorPlan>();
}

/// <summary>
/// Holds the site layout: every zone with its building, floor and room,
/// the optional room map, the link direction and its place on the floor
/// plan, plus one floor plan per floor. One app runs the whole site, so
/// the list has no fixed size. Saved next to zone.json in the state folder.
/// </summary>
public sealed class PlaceStore
{
    public static readonly string[] Directions = { "north", "south", "east", "west" };

    private readonly string _path;

    public PlaceStore(string path, string zoneName)
    {
        _path = path;
        Current = Load(path) ?? Seed(zoneName);
        if (!File.Exists(path))
        {
            Save(Current);
        }
    }

    public PlaceState Current { get; private set; }

    /// <summary>Replace the whole state. Returns an error, or null when saved.</summary>
    public string? Replace(PlaceState next)
    {
        var zones = new List<PlaceZone>();
        foreach (var zone in next.Zones ?? new List<PlaceZone>())
        {
            var clean = zone with
            {
                Slug = (zone.Slug ?? "").Trim(),
                Building = (zone.Building ?? "").Trim(),
                Floor = (zone.Floor ?? "").Trim(),
                Room = (zone.Room ?? "").Trim(),
                Zone = (zone.Zone ?? "").Trim(),
                Map = SafeMapName(zone.Map),
                Direction = (zone.Direction ?? "").Trim().ToLowerInvariant(),
                X = Clamp(zone.X),
                Y = Clamp(zone.Y),
            };
            if (clean.Slug.Length == 0) return "Zone slug is required.";
            if (clean.Building.Length == 0) return $"Building is required for {clean.Zone}.";
            if (clean.Floor.Length == 0) return $"Floor is required for {clean.Zone}.";
            if (clean.Room.Length == 0) return $"Room is required for {clean.Zone}.";
            if (clean.Zone.Length == 0) return "Zone name is required.";
            if (!Directions.Contains(clean.Direction))
            {
                return $"Link direction must be north, south, east or west ({clean.Zone}).";
            }
            zones.Add(clean);
        }
        if (zones.Select(zone => zone.Slug).Distinct(StringComparer.OrdinalIgnoreCase).Count() != zones.Count)
        {
            return "Zone slugs must be unique.";
        }

        var plans = new List<FloorPlan>();
        foreach (var plan in next.Plans ?? new List<FloorPlan>())
        {
            var clean = plan with
            {
                Building = (plan.Building ?? "").Trim(),
                Floor = (plan.Floor ?? "").Trim(),
                Map = SafeMapName(plan.Map),
            };
            if (clean.Building.Length == 0 || clean.Floor.Length == 0) return "A floor plan needs a building and a floor.";
            if (clean.Map.Length == 0) return "A floor plan needs a map file.";
            plans.Add(clean);
        }
        if (plans.Select(plan => (plan.Building.ToLowerInvariant(), plan.Floor.ToLowerInvariant())).Distinct().Count() != plans.Count)
        {
            return "A floor has one floor plan.";
        }

        Current = new PlaceState { Zones = zones, Plans = plans };
        Save(Current);
        return null;
    }

    /// <summary>The first start has the configured zone, with no location yet.</summary>
    public static PlaceState Seed(string zoneName)
    {
        var name = string.IsNullOrWhiteSpace(zoneName) ? "Zone" : zoneName.Trim();
        return new PlaceState
        {
            Zones = new List<PlaceZone> { new() { Slug = Slug(name), Zone = name, Direction = "east" } },
            Plans = new List<FloorPlan>(),
        };
    }

    /// <summary>A file-safe map name: lowercase letters, digits, dot, dash and underscore only.</summary>
    public static string SafeMapName(string? name)
    {
        var clean = (name ?? "").Trim().ToLowerInvariant();
        if (clean.Length == 0 || clean.Length > 100 || clean.Contains("..")) return "";
        foreach (var c in clean)
        {
            var ok = c is >= 'a' and <= 'z' or >= '0' and <= '9' or '.' or '-' or '_';
            if (!ok) return "";
        }
        return clean;
    }

    public static string Slug(string name)
    {
        var chars = name.Trim().ToLowerInvariant()
            .Select(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' ? c : '-')
            .ToArray();
        var slug = string.Join('-', new string(chars).Split('-', StringSplitOptions.RemoveEmptyEntries));
        return slug.Length == 0 ? "zone" : slug[..Math.Min(slug.Length, 60)];
    }

    private static double? Clamp(double? value) =>
        value is null ? null : Math.Round(Math.Clamp(value.Value, 0, 100), 1);

    private void Save(PlaceState state)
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

    private static PlaceState? Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return null;
            var state = JsonSerializer.Deserialize<PlaceState>(File.ReadAllText(path));
            if (state is null) return null;
            return state with
            {
                Zones = state.Zones ?? new List<PlaceZone>(),
                Plans = state.Plans ?? new List<FloorPlan>(),
            };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }
}
