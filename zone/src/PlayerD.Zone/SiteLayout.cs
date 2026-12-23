namespace PlayerD.Zone;

/// <summary>One zone's speaker slots on the shared Dante device.</summary>
public sealed record ZoneAudio(
    string Slug,
    string Name,
    bool Primary,
    IReadOnlyList<SpeakerOut> Speakers);

/// <summary>
/// All zones on one Dante device (one Inferno soundcard) in one app.
/// Speaker outputs (TX) are allocated to zones in place order, starting
/// at channel 0, up to 256 channels in total. RX channels are the Dante
/// inputs (Dante in). The device name comes from the configured zone.
/// </summary>
public sealed record SiteLayout(
    IReadOnlyList<SpeakerOut> Speakers,
    IReadOnlyList<ZoneAudio> Zones,
    int TxChannels,
    int RxChannels,
    string DeviceName,
    int SampleRate)
{
    public static SiteLayout From(
        ZoneSettings zone,
        IReadOnlyList<PlaceZone> places,
        IReadOnlyList<DanteMap> patch,
        int inputs,
        int sampleRate)
    {
        var placeList = places is { Count: > 0 }
            ? places
            : new List<PlaceZone> { new() { Slug = PlaceStore.Slug(zone.Name), Zone = zone.Name } };
        var primaryPlace = placeList.FirstOrDefault(place =>
            Same(place.Zone, zone.Name)
            || Same(place.Slug, zone.Name)
            || Same(place.Slug, PlaceStore.Slug(zone.Name)));

        var usedRows = new bool[patch.Count];
        var zones = new List<ZoneAudio>();
        // Channels already promised to a patch row keep their place.
        var taken = new bool[256];
        foreach (var row in patch.Where(row => row.Output is >= 0 and < 256))
        {
            for (var c = row.Output!.Value; c < Math.Min(256, row.Output.Value + Width(row)); c++) taken[c] = true;
        }
        foreach (var place in placeList)
        {
            var isPrimary = ReferenceEquals(place, primaryPlace);
            var name = string.IsNullOrWhiteSpace(place.Zone) ? place.Slug : place.Zone;
            var speakers = new List<SpeakerOut>();
            var matched = false;
            for (var i = 0; i < patch.Count; i++)
            {
                if (usedRows[i])
                {
                    continue;
                }
                var row = patch[i];
                if (!RowMatches(row, place, zone, isPrimary))
                {
                    continue;
                }
                usedRows[i] = true;
                matched = true;
                var channels = Width(row);
                var start = row.Output is >= 0 and var fixedStart && fixedStart + channels <= 256
                    ? fixedStart
                    : Take(taken, channels);
                if (start is null)
                {
                    continue;
                }
                var label = string.IsNullOrWhiteSpace(row.Label) ? $"Rx {row.Channel}" : row.Label;
                speakers.Add(new SpeakerOut(row.Id, label, channels, start.Value));
            }
            // The legacy YAML speakers are the fallback for the primary
            // zone only, when no patch row maps a speaker to it.
            if (isPrimary && !matched)
            {
                foreach (var label in zone.Speakers)
                {
                    if (Take(taken, 1) is not { } free)
                    {
                        break;
                    }
                    speakers.Add(new SpeakerOut($"yaml-{free}", label, 1, free));
                }
            }
            zones.Add(new ZoneAudio(place.Slug, name, isPrimary, speakers));
        }

        var totalUsed = zones
            .SelectMany(item => item.Speakers)
            .Select(speaker => speaker.StartChannel + speaker.Channels)
            .DefaultIfEmpty(0)
            .Max();
        var primaryChannels = primaryPlace is null ? 0 : zone.Channels;
        var txChannels = Math.Clamp(Math.Max(primaryChannels, totalUsed), 1, 256);
        var multiple = zones.Count > 1;
        var flat = new List<SpeakerOut>();
        foreach (var item in zones)
        {
            foreach (var speaker in item.Speakers)
            {
                flat.Add(multiple ? speaker with { Label = $"{item.Name} / {speaker.Label}" } : speaker);
            }
        }

        return new SiteLayout(
            flat,
            zones,
            txChannels,
            Math.Clamp(inputs, 1, 256),
            zone.DanteName,
            sampleRate);
    }

    private static int Width(DanteMap row) => row.Layout == "stereo" ? 2 : 1;

    private static int? Take(bool[] taken, int width)
    {
        for (var start = 0; start + width <= taken.Length; start++)
        {
            if (taken.AsSpan(start, width).Contains(true)) continue;
            taken.AsSpan(start, width).Fill(true);
            return start;
        }
        return null;
    }

    /// <summary>
    /// A patch row belongs to a zone by its slug or name. The primary
    /// zone also accepts the configured zone name and slug.
    /// </summary>
    private static bool RowMatches(DanteMap row, PlaceZone place, ZoneSettings zone, bool isPrimary) =>
        Same(row.ZoneName, place.Slug)
        || Same(row.ZoneName, place.Zone)
        || (isPrimary
            && (Same(row.ZoneName, zone.Name) || Same(row.ZoneName, PlaceStore.Slug(zone.Name))));

    private static bool Same(string? left, string? right) =>
        !string.IsNullOrWhiteSpace(left)
        && !string.IsNullOrWhiteSpace(right)
        && string.Equals(left.Trim(), right.Trim(), StringComparison.OrdinalIgnoreCase);
}
