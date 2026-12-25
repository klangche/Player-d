using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>Whether one page shows the PANIC button.</summary>
public sealed record PanicPage(string? Page, bool Button);

/// <summary>
/// The pages an admin took the PANIC button away from, in
/// panic-pages.json. Every page not listed shows it.
/// </summary>
public sealed class PanicPages
{
    /// <summary>The fixed pages. A zone address is z/&lt;slug&gt; or g/&lt;slug&gt;.</summary>
    public static readonly string[] Fixed = { "login", "zones", "mixer", "places", "speakers", "settings" };

    private readonly string _path;
    private readonly object _gate = new();
    private readonly HashSet<string> _hidden;

    public PanicPages(string path)
    {
        _path = path;
        _hidden = Load(path);
    }

    public IReadOnlyList<string> Hidden
    {
        get { lock (_gate) return _hidden.Order().ToList(); }
    }

    public bool Shows(string page)
    {
        lock (_gate) return !_hidden.Contains(page);
    }

    public void Set(string page, bool button)
    {
        lock (_gate)
        {
            if (button) _hidden.Remove(page);
            else _hidden.Add(page);
            Save();
        }
    }

    /// <summary>Drops removed zones, so a new zone with an old name shows the button.</summary>
    public void Keep(IEnumerable<string> links)
    {
        var keep = links.Concat(Fixed).ToHashSet(StringComparer.OrdinalIgnoreCase);
        lock (_gate)
        {
            if (_hidden.RemoveWhere(page => !keep.Contains(page)) > 0) Save();
        }
    }

    private void Save()
    {
        try
        {
            var directory = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
            File.WriteAllText(_path, JsonSerializer.Serialize(_hidden));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // The volume is not writable: keep the setting in memory.
        }
    }

    private static HashSet<string> Load(string path)
    {
        var hidden = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        try
        {
            if (File.Exists(path))
            {
                hidden.UnionWith(JsonSerializer.Deserialize<List<string>>(File.ReadAllText(path)) ?? new());
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            // Unreadable file: every page shows the button.
        }
        return hidden;
    }
}
