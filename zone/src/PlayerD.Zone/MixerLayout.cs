namespace PlayerD.Zone;

/// <summary>One speaker output on the zone's Dante device.</summary>
public sealed record SpeakerOut(string Id, string Label, int Channels, int StartChannel);

/// <summary>
/// The zone's Dante streams: RX channels are inputs (Dante in) and TX
/// channels are the speaker outputs. Speaker slots come from the Dante
/// patch rows for this zone. The YAML speaker names are the fallback.
/// </summary>
public sealed record MixerLayout(
    IReadOnlyList<SpeakerOut> Speakers,
    int TxChannels,
    int RxChannels,
    string DeviceName,
    int SampleRate)
{
    public static MixerLayout From(
        ZoneSettings zone,
        IReadOnlyList<DanteMap> patch,
        int inputs,
        int sampleRate)
    {
        var speakers = new List<SpeakerOut>();
        var start = 0;
        var rows = patch.Where(row => SameZone(row.ZoneName, zone.Name)).ToList();
        if (rows.Count > 0)
        {
            foreach (var row in rows)
            {
                var channels = row.Layout == "stereo" ? 2 : 1;
                if (start + channels > zone.Channels)
                {
                    break;
                }
                var label = string.IsNullOrWhiteSpace(row.Label) ? $"Rx {row.Channel}" : row.Label;
                speakers.Add(new SpeakerOut(row.Id, label, channels, start));
                start += channels;
            }
        }
        else
        {
            foreach (var label in zone.Speakers)
            {
                if (start + 1 > zone.Channels)
                {
                    break;
                }
                speakers.Add(new SpeakerOut($"yaml-{start}", label, 1, start));
                start += 1;
            }
        }

        return new MixerLayout(speakers, zone.Channels, Math.Clamp(inputs, 1, 256), zone.DanteName, sampleRate);
    }

    /// <summary>The patch stores the zone slug from the web, or its name.</summary>
    private static bool SameZone(string value, string name) =>
        value.Equals(name, StringComparison.OrdinalIgnoreCase)
        || value.Equals(Slug(name), StringComparison.OrdinalIgnoreCase);

    private static string Slug(string name)
    {
        var chars = name.ToLowerInvariant()
            .Select(c => char.IsLetterOrDigit(c) ? c : '-')
            .ToArray();
        var text = new string(chars);
        while (text.Contains("--"))
        {
            text = text.Replace("--", "-");
        }
        return text.Trim('-');
    }
}
