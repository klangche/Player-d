namespace PlayerD.Zone;

/// <summary>
/// Where the zone keeps its state files: zone.json, dante.json, groups.json,
/// mixer.json, levels.json and auth.json. PLAYERD_CONFIG_DIR wins when it is
/// set. Without it the app uses /var/lib/player-d, or /config when an older
/// install already has that folder, so its data stays where it is.
/// </summary>
public static class StateDirectory
{
    public const string Default = "/var/lib/player-d";
    public const string Legacy = "/config";

    public static string Resolve(string? configured, string? legacy = Legacy)
    {
        if (!string.IsNullOrWhiteSpace(configured))
        {
            return configured.Trim();
        }
        if (legacy is not null && Directory.Exists(legacy))
        {
            return legacy;
        }
        return Default;
    }
}
