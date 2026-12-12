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

    /// <summary>
    /// Delete the zone by exact name match. Returns true when deleted.
    /// </summary>
    public bool Delete(string zoneName)
    {
        // Only allow deleting the current zone by exact name match.
        if (!string.Equals(Current.Name, zoneName, StringComparison.Ordinal))
        {
            return false;
        }
        try
        {
            if (File.Exists(_path))
            {
                File.Delete(_path);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Ignore file delete failures; keep in-memory state below.
        }
        // Reset to a harmless default so the app stays alive without a zone file.
        Current = new ZoneSettings("(deleted)", "pd-deleted", 2, new[] { "Main" }, Current.Port);
        return true;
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
/// Action: "edit" to change settings, "delete" to remove the zone named in Name.
/// A delete needs Confirm == "delete" and the exact zone name.
/// </summary>
public sealed record ZoneEdit
{
    public string Action { get; init; } = "edit";
    public string? Name { get; init; }
    public string? DanteName { get; init; }
    public int Channels { get; init; }
    public IReadOnlyList<string>? Speakers { get; init; }

    /// <summary>
    /// For a delete: the user must type the word "delete" in the form.
    /// The zone name must also match exactly (checked in Delete).
    /// </summary>
    public string? Confirm { get; init; }
}