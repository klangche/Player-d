namespace PlayerD.Zone;

/// <summary>
/// One zone, as set in the stack YAML. Step 2 keeps it read-only: the
/// YAML is the only place that changes a zone.
/// </summary>
public sealed record ZoneSettings(
    string Name,
    string DanteName,
    int Channels,
    IReadOnlyList<string> Speakers,
    int Port)
{
    public static ZoneSettings From(
        string? name,
        string? danteName,
        string? channels,
        string? speakers,
        string? port)
    {
        var speakerList = (speakers ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToList();
        if (speakerList.Count == 0)
        {
            speakerList.Add("Main");
        }

        return new ZoneSettings(
            Clean(name, "Zone"),
            Clean(danteName, "pd-zone"),
            ParseInt(channels, 1, 256, 2),
            speakerList,
            ParseInt(port, 1, 65535, 8080));
    }

    private static string Clean(string? value, string fallback) =>
        string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();

    private static int ParseInt(string? value, int min, int max, int fallback) =>
        int.TryParse(value, out var parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}
