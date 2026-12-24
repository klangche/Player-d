using System.Diagnostics;

namespace PlayerD.Zone;

/// <summary>
/// The local receivers: one Spotify Connect device per zone, named after the
/// zone. AirPlay is one receiver for the primary zone and only on request,
/// because its timing helper needs the same ports as the Dante clock.
/// </summary>
public sealed class Receivers : IDisposable
{
    private readonly string _pipeDir;
    private readonly int _zoneRate;
    private readonly bool _airplayEnabled;
    private readonly ILogger _log;
    private readonly object _gate = new();
    private readonly Dictionary<string, (string Name, ReceiverAudio Audio)> _spotify = new();
    private (string Name, ReceiverAudio Audio)? _airplay;

    public Receivers(string pipeDir, int zoneRate, bool airplayEnabled, ILogger log)
    {
        _pipeDir = pipeDir;
        _zoneRate = zoneRate;
        _airplayEnabled = airplayEnabled;
        _log = log;
    }

    public ReceiverAudio? Spotify(string slug)
    {
        lock (_gate) { return _spotify.TryGetValue(slug, out var item) ? item.Audio : null; }
    }

    public ReceiverAudio? AirPlay
    {
        get { lock (_gate) { return _airplay?.Audio; } }
    }

    /// <summary>Starts, stops and renames receivers to match the zones.</summary>
    public void Sync(IReadOnlyList<ZoneAudio> zones)
    {
        lock (_gate)
        {
            foreach (var slug in _spotify.Keys.ToList())
            {
                if (!zones.Any(zone => zone.Slug == slug && zone.Name == _spotify[slug].Name))
                {
                    _spotify[slug].Audio.Stop();
                    _spotify.Remove(slug);
                }
            }
            foreach (var zone in zones)
            {
                if (!_spotify.ContainsKey(zone.Slug))
                {
                    _spotify[zone.Slug] = (zone.Name, Start("spotify", zone, SpotifyProcess));
                }
            }

            var primary = zones.FirstOrDefault(zone => zone.Primary);
            if (_airplay is { } current && current.Name != primary?.Name)
            {
                current.Audio.Stop();
                _airplay = null;
            }
            if (_airplayEnabled && _airplay is null && primary is not null)
            {
                _airplay = (primary.Name, Start("airplay", primary, AirPlayProcess));
            }
        }
    }

    public void Dispose()
    {
        lock (_gate)
        {
            foreach (var item in _spotify.Values) item.Audio.Stop();
            _spotify.Clear();
            _airplay?.Audio.Stop();
            _airplay = null;
        }
    }

    private ReceiverAudio Start(string kind, ZoneAudio zone, Func<ZoneAudio, string, ProcessStartInfo> process)
    {
        var pipe = Path.Combine(_pipeDir, $"{kind}-{PlaceStore.Slug(zone.Slug)}.fifo");
        var audio = new ReceiverAudio(pipe, _zoneRate, _log, process(zone, pipe));
        audio.Start();
        return audio;
    }

    private static ProcessStartInfo SpotifyProcess(ZoneAudio zone, string pipe)
    {
        var start = new ProcessStartInfo("librespot") { UseShellExecute = false };
        // The script is found on PATH: the package and the installer use
        // different folders.
        foreach (var argument in new[] { "--name", zone.Name, "--backend", "pipe", "--device", pipe, "--bitrate", "320", "--onevent", "spotify-event.sh" })
        {
            start.ArgumentList.Add(argument);
        }
        start.Environment["PLAYERD_ZONE_SLUG"] = zone.Slug;
        return start;
    }

    private static ProcessStartInfo AirPlayProcess(ZoneAudio zone, string pipe)
    {
        var start = new ProcessStartInfo("shairport-sync") { UseShellExecute = false };
        foreach (var argument in new[] { "--name", zone.Name, "-o", "pipe", "--", pipe })
        {
            start.ArgumentList.Add(argument);
        }
        return start;
    }
}
