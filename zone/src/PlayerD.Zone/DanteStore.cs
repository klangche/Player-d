using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>
/// Dante manager state: every Dante device is a speaker. The app maps
/// speaker channels to zones freely. State saves to a JSON file on the
/// zone volume. No amps: Dante only.
/// </summary>
public sealed class DanteStore
{
    private readonly string _path;

    public DanteStore(string path)
    {
        _path = path;
        var loaded = Load(path) ?? new DanteState();
        Current = loaded with { Patch = WithOutputs(loaded.Patch) };
        if (!File.Exists(path) || loaded.Patch.Any(row => row.Output is null))
        {
            Save(Current);
        }
    }

    public DanteState Current { get; private set; }

    public DanteState Update(DanteState next)
    {
        Current = next;
        Save(next);
        return Current;
    }

    public string? AddDevice(DanteDevice device)
    {
        var name = device.Name?.Trim();
        if (string.IsNullOrWhiteSpace(name)) return "Device name is required.";
        if (Current.Devices.Any(d => string.Equals(d.Name, name, StringComparison.OrdinalIgnoreCase)))
        {
            return $"A Dante speaker named {name} already exists.";
        }
        var channels = Math.Clamp(device.RxChannels, 1, 256);
        var added = device with { Name = name, RxChannels = channels, Id = string.IsNullOrWhiteSpace(device.Id) ? Guid.NewGuid().ToString("n")[..8] : device.Id };
        Update(Current with { Devices = Current.Devices.Concat(new[] { added }).ToList() });
        return null;
    }

    public bool RemoveDevice(string deviceId)
    {
        if (!Current.Devices.Any(d => d.Id == deviceId)) return false;
        Update(Current with
        {
            Devices = Current.Devices.Where(d => d.Id != deviceId).ToList(),
            Patch = Current.Patch.Where(p => p.DeviceId != deviceId).ToList(),
        });
        return true;
    }

    public string? MapSpeaker(DanteMap map)
    {
        if (!Current.Devices.Any(d => d.Id == map.DeviceId)) return "Dante speaker not found.";
        if (string.IsNullOrWhiteSpace(map.ZoneName)) return "Zone name is required.";
        var layout = map.Layout ?? "mono-lr";
        var added = layoutChannels(layout);
        var total = Current.Patch.Sum(p => layoutChannels(p.Layout));
        // Moving the same row does not add channels.
        var existing = Current.Patch.FirstOrDefault(p => p.Id == map.Id);
        var baseTotal = existing is null ? total : total - layoutChannels(existing.Layout);
        if (baseTotal + added > 256) return "Speaker channels: 256 of 256 used. Remove a speaker first.";
        if (string.IsNullOrWhiteSpace(map.Id))
        {
            map = map with { Id = Guid.NewGuid().ToString("n")[..8] };
        }
        var others = Current.Patch.Where(p => p.DeviceId == map.DeviceId && p.Id != map.Id).ToList();
        if (others.Any(p => p.Channel == map.Channel)) return $"Rx {map.Channel} is already mapped. One speaker per Rx channel.";
        if (added == 2 && others.Any(p => p.Channel == map.Channel + 1)) return $"Rx {map.Channel + 1} is already mapped; a stereo speaker needs two free channels.";

        var output = existing is not null && layoutChannels(existing.Layout) == added
            ? existing.Output
            : FreeOutput(Current.Patch.Where(p => p.Id != map.Id), added);
        if (output is null) return "No free speaker channels next to each other. Remove a speaker first.";
        var nextPatch = Current.Patch.Where(p => p.Id != map.Id).Concat(new[] { map with { Layout = layout, Output = output } }).ToList();
        Update(Current with { Patch = nextPatch });
        return null;
    }

    public bool UnmapSpeaker(string mapId)
    {
        if (!Current.Patch.Any(p => p.Id == mapId)) return false;
        Update(Current with { Patch = Current.Patch.Where(p => p.Id != mapId).ToList() });
        return true;
    }

    private static int? FreeOutput(IEnumerable<DanteMap> rows, int width)
    {
        var used = new HashSet<int>();
        foreach (var row in rows.Where(row => row.Output is not null))
        {
            for (var i = 0; i < layoutChannels(row.Layout); i++) used.Add(row.Output!.Value + i);
        }
        for (var start = 0; start + width <= 256; start++)
        {
            if (Enumerable.Range(start, width).All(channel => !used.Contains(channel))) return start;
        }
        return null;
    }

    /// <summary>Gives rows saved by an older version their output channel.</summary>
    private static IReadOnlyList<DanteMap> WithOutputs(IReadOnlyList<DanteMap> patch)
    {
        var rows = patch.ToList();
        for (var i = 0; i < rows.Count; i++)
        {
            if (rows[i].Output is null)
            {
                rows[i] = rows[i] with { Output = FreeOutput(rows, layoutChannels(rows[i].Layout)) };
            }
        }
        return rows;
    }

    private static int layoutChannels(string layout) => layout == "stereo" ? 2 : 1;

    private void Save(DanteState state)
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

    private static DanteState? Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return null;
            return JsonSerializer.Deserialize<DanteState>(File.ReadAllText(path));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }
}

/// <summary>Dante manager state saved in /config/dante.json.</summary>
public sealed record DanteState
{
    public IReadOnlyList<DanteDevice> Devices { get; init; } = new List<DanteDevice>();
    public IReadOnlyList<DanteMap> Patch { get; init; } = new List<DanteMap>();
}

/// <summary>One Dante device = one speaker.</summary>
public sealed record DanteDevice
{
    public string Id { get; init; } = "";
    public string Name { get; init; } = "";
    public string Ip { get; init; } = "";
    public int Rate { get; init; } = 48000;
    public bool Reachable { get; init; } = true;
    public int RxChannels { get; init; } = 2;
}

/// <summary>One speaker channel mapped to a zone by zone name.</summary>
public sealed record DanteMap
{
    public string Id { get; init; } = "";
    public string DeviceId { get; init; } = "";
    public int Channel { get; init; }
    public string ZoneName { get; init; } = "";
    public string Label { get; init; } = "";
    public string Layout { get; init; } = "mono-lr";
    /// <summary>
    /// First speaker output channel (zero-based) on the Player-d device. Set
    /// once when the speaker is mapped, so Dante subscriptions stay put when
    /// zones are added or moved.
    /// </summary>
    public int? Output { get; init; }
}
