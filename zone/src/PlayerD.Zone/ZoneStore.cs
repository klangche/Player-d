using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>
/// Holds the zone settings and saves them to a JSON file on the
/// zone volume. On first start (no file) the settings seeded from
/// the YAML are written to the file; after that the file wins and
/// the YAML values are ignored.
/// </summary>
public sealed class ZoneStore
{
    private readonly string _path;

    public ZoneStore(string path, ZoneSettings seed)
    {
        _path = path;
        Current = Load(path) ?? seed;
        if (!File.Exists(path))
        {
            Save(Current);
        }
    }

    public ZoneSettings Current { get; private set; }

    public ZoneSettings Update(ZoneSettings next)
    {
        Current = next;
        Save(next);
        return Current;
    }

    private void Save(ZoneSettings settings)
    {
        try
        {
            var directory = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory))
            {
                Directory.CreateDirectory(directory);
            }
            File.WriteAllText(_path, JsonSerializer.Serialize(settings));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // The volume is not writable: keep the settings in memory.
        }
    }

    private static ZoneSettings? Load(string path)
    {
        try
        {
            if (!File.Exists(path))
            {
                return null;
            }
            return JsonSerializer.Deserialize<ZoneSettings>(File.ReadAllText(path));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }
}

/// <summary>
/// The editable zone settings sent by the web page. The port is
/// missing on purpose: it stays in the stack YAML.
/// </summary>
public sealed record ZoneEdit(
    string? Name,
    string? DanteName,
    int Channels,
    IReadOnlyList<string>? Speakers);
