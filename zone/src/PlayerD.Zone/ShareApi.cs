namespace PlayerD.Zone;

/// <summary>One change from the no-sign-in page. Only the fields sent are changed.</summary>
public sealed record GuestChange
{
    public int? Master { get; init; }
    public bool? Muted { get; init; }
    public GuestLevel? Source { get; init; }
    public GuestLevel? Speaker { get; init; }
}

public sealed record GuestLevel(string? Id, int Level, bool Muted);

/// <summary>
/// The zone links. /api/share is the admin side and needs a session.
/// /api/public needs none and returns and changes only what the admin
/// opened for that address. A closed and an unknown address look the same.
/// </summary>
public static class ShareApi
{
    private static readonly string[] GuestSources = { "spotify", "airplay" };

    private sealed record GroupBase(Dictionary<string, int> From, Dictionary<string, int> Set);

    public static void MapShare(
        this WebApplication app,
        ShareStore shares,
        Func<SiteLayout> layout,
        LevelsStore levels,
        MixerStore mixer,
        GroupStore groups,
        SpotifyZones spotify,
        Func<bool> airplay,
        Action<LevelsState> saveLevels)
    {
        var gate = new object();
        // Where a linked zone's volume drag started, as in web/src/live.ts.
        var bases = new Dictionary<string, GroupBase>(StringComparer.OrdinalIgnoreCase);

        // The linked zone at this slug (it wins, as in the web page), or the zone.
        (string Name, ZoneGroup? Group, List<ZoneAudio> Members)? Find(string slug)
        {
            var zones = layout().Zones;
            var group = (groups.Current.Groups ?? new List<ZoneGroup>())
                .FirstOrDefault(item => string.Equals(item.Slug, slug, StringComparison.OrdinalIgnoreCase));
            if (group is not null)
            {
                var linked = (groups.Current.Links ?? new List<ZoneLink>())
                    .Where(link => string.Equals(link.GroupSlug, group.Slug, StringComparison.OrdinalIgnoreCase))
                    .Select(link => link.ZoneSlug)
                    .ToHashSet(StringComparer.OrdinalIgnoreCase);
                var members = zones.Where(zone => group.Slug == "all-zones" || linked.Contains(zone.Slug)).ToList();
                return (group.Name, group, members);
            }
            var found = zones.FirstOrDefault(zone => string.Equals(zone.Slug, slug, StringComparison.OrdinalIgnoreCase));
            return found is null ? null : (found.Name, null, new List<ZoneAudio> { found });
        }

        ZoneMix Mix(ZoneAudio zone) => ZoneMix.For(zone, levels.Current, mixer.Current);

        object View(string slug, (string Name, ZoneGroup? Group, List<ZoneAudio> Members) found, ZoneShare share)
        {
            var mixes = found.Members.Select(Mix).ToList();
            var zone = found.Group is null ? found.Members[0] : null;
            var mix = zone is null ? null : mixes[0];
            var track = zone is null ? null : spotify.For(zone.Slug).NowPlaying;
            return new
            {
                slug,
                name = found.Name,
                linked = found.Group is not null,
                track,
                volume = share.Volume
                    ? new
                    {
                        master = mixes.Count == 0 ? -12 : mixes.Max(item => item.Master),
                        muted = mixes.Count > 0 && mixes.All(item => item.Muted),
                    }
                    : null,
                sources = share.Sources && zone is not null
                    ? GuestSources
                        .Where(kind => kind != "airplay" || (zone.Primary && airplay()))
                        .Select(kind => new { id = kind, level = mix!.Source(kind).Level, muted = mix.Source(kind).Muted })
                        .ToList()
                    : null,
                speakers = share.Speakers && zone is not null
                    ? zone.Speakers
                        .Where(speaker => !speaker.Id.StartsWith("yaml-", StringComparison.Ordinal))
                        .Select(speaker => new
                        {
                            id = speaker.Id,
                            label = speaker.Label,
                            level = mix!.Speaker(speaker.Id).Level,
                            muted = mix.Speaker(speaker.Id).Muted,
                        })
                        .ToList()
                    : null,
            };
        }

        app.MapGet("/api/share", () => Results.Ok(shares.All));

        app.MapPut("/api/share/{slug}", (string slug, ZoneShare share) =>
            Find(slug) is null
                ? Results.NotFound(new { error = "Zone not found." })
                : Results.Ok(shares.Set(slug, share)));

        app.MapGet("/api/public/zones/{slug}", (string slug) =>
        {
            var share = shares.For(slug);
            return share.Open && Find(slug) is { } found
                ? Results.Ok(View(slug, found, share))
                : Results.NotFound(new { error = "Sign in to open this zone." });
        });

        app.MapPost("/api/public/zones/{slug}", (string slug, GuestChange change) =>
        {
            var share = shares.For(slug);
            if (!share.Open || Find(slug) is not { } found)
            {
                return Results.NotFound(new { error = "Sign in to open this zone." });
            }
            var zone = found.Group is null ? found.Members[0] : null;
            var volume = change.Master is not null || change.Muted is not null;
            var source = change.Source;
            var speaker = change.Speaker;
            var allowed =
                (!volume || share.Volume)
                && (source is null || (share.Sources && zone is not null && GuestSources.Contains(source.Id)))
                && (speaker is null || (share.Speakers && zone is not null && zone.Speakers.Any(item => item.Id == speaker.Id)));
            if (!allowed)
            {
                return Results.Json(new { error = "Sign in to change this." }, statusCode: 403);
            }

            lock (gate)
            {
                var next = new Dictionary<string, ZoneLevels>(levels.Current.Zones ?? new(), StringComparer.OrdinalIgnoreCase);
                var mixes = found.Members.ToDictionary(item => item.Slug, Mix);

                // A linked zone moves every member by the same step.
                var masters = mixes.ToDictionary(item => item.Key, item => item.Value.Master);
                if (change.Master is { } master && found.Group is not null && masters.Count > 0)
                {
                    var last = bases.GetValueOrDefault(slug);
                    var same = last is not null
                        && last.Set.Count == masters.Count
                        && masters.All(item => last.Set.TryGetValue(item.Key, out var set) && set == item.Value);
                    var from = same ? last!.From : new Dictionary<string, int>(masters);
                    var delta = MixerMath.ClampDb(master) - from.Values.Max();
                    masters = from.ToDictionary(item => item.Key, item => MixerMath.ClampDb(item.Value + delta));
                    bases[slug] = new GroupBase(from, masters);
                }
                else if (change.Master is { } own && zone is not null)
                {
                    masters[zone.Slug] = MixerMath.ClampDb(own);
                }

                foreach (var member in found.Members)
                {
                    var mix = mixes[member.Slug];
                    var sources = new Dictionary<string, MixerLevel>(mix.Sources);
                    var speakers = new Dictionary<string, MixerLevel>(mix.Speakers);
                    if (source is not null) sources[source.Id!] = new MixerLevel { Level = source.Level, Muted = source.Muted };
                    if (speaker is not null) speakers["sp-" + speaker.Id] = new MixerLevel { Level = speaker.Level, Muted = speaker.Muted };
                    // levels.json may key a zone by its name: keep one entry.
                    next.Remove(member.Name);
                    next[member.Slug] = new ZoneLevels
                    {
                        Master = masters[member.Slug],
                        // A volume move unmutes, as in the signed-in page.
                        Muted = change.Muted ?? (change.Master is null && mix.Muted),
                        Active = mix.Active,
                        Sources = sources,
                        Speakers = speakers,
                    };
                }
                saveLevels(new LevelsState { Zones = next });
            }
            return Results.Ok(View(slug, found, share));
        });
    }
}
