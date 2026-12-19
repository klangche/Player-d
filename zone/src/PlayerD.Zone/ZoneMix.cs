namespace PlayerD.Zone;

/// <summary>
/// The audio-side levels for one zone: master, mute, active source and
/// the source and speaker levels. The WebGUI levels (levels.json) are
/// the source for every zone; the primary zone falls back to the mixer
/// state (mixer.json) when levels.json has no entry for it. Other zones
/// default to -12 dB master, the default source levels and 0 dB speakers.
/// </summary>
public sealed record ZoneMix(
    string Slug,
    string Name,
    int Master,
    bool Muted,
    string Active,
    IReadOnlyDictionary<string, MixerLevel> Sources,
    IReadOnlyDictionary<string, MixerLevel> Speakers)
{
    public MixerLevel Source(string kind) =>
        Sources.TryGetValue(kind, out var level) ? level : new MixerLevel { Level = -18 };

    /// <summary>The web keys speakers as sp-&lt;patch id&gt;; accept both forms.</summary>
    public MixerLevel Speaker(string id)
    {
        if (Speakers.TryGetValue(id, out var level))
        {
            return level;
        }
        if (id.StartsWith("sp-", StringComparison.Ordinal)
            && Speakers.TryGetValue(id[3..], out level))
        {
            return level;
        }
        if (Speakers.TryGetValue("sp-" + id, out level))
        {
            return level;
        }
        return new MixerLevel { Level = 0 };
    }

    public static ZoneMix For(ZoneAudio zone, LevelsState levels, MixerState mixer)
    {
        var saved = Find(levels.Zones, zone);
        if (saved is not null)
        {
            return new ZoneMix(
                zone.Slug,
                zone.Name,
                MixerMath.ClampDb(saved.Master),
                saved.Muted,
                saved.Active,
                Clean(saved.Sources) ?? Clean(MixerState.DefaultSources())!,
                Clean(saved.Speakers) ?? new Dictionary<string, MixerLevel>());
        }
        if (zone.Primary)
        {
            return new ZoneMix(
                zone.Slug,
                zone.Name,
                MixerMath.ClampDb(mixer.Master),
                mixer.Muted,
                "dante",
                Clean(mixer.Sources) ?? Clean(MixerState.DefaultSources())!,
                Clean(mixer.Speakers) ?? new Dictionary<string, MixerLevel>());
        }
        return new ZoneMix(
            zone.Slug,
            zone.Name,
            -12,
            false,
            "dante",
            Clean(MixerState.DefaultSources())!,
            new Dictionary<string, MixerLevel>());
    }

    private static ZoneLevels? Find(Dictionary<string, ZoneLevels>? savedZones, ZoneAudio zone)
    {
        if (savedZones is null)
        {
            return null;
        }
        foreach (var (key, value) in savedZones)
        {
            if (string.Equals(key, zone.Slug, StringComparison.OrdinalIgnoreCase)
                || string.Equals(key, zone.Name, StringComparison.OrdinalIgnoreCase))
            {
                return value;
            }
        }
        return null;
    }

    private static Dictionary<string, MixerLevel>? Clean(Dictionary<string, MixerLevel>? levels)
    {
        if (levels is null)
        {
            return null;
        }
        var clean = new Dictionary<string, MixerLevel>();
        foreach (var (key, value) in levels)
        {
            if (string.IsNullOrWhiteSpace(key))
            {
                continue;
            }
            clean[key.Trim()] = new MixerLevel
            {
                Level = MixerMath.ClampDb(value?.Level ?? 0),
                Muted = value?.Muted ?? false,
            };
        }
        return clean;
    }
}
