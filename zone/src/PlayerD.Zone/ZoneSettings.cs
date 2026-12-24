namespace PlayerD.Zone;

/// <summary>
/// Zone settings: seeded from the stack YAML on first start, then
/// held and saved by the app itself (see <see cref="ZoneStore"/>).
/// The port is not edited in the app; it stays in the YAML.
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
