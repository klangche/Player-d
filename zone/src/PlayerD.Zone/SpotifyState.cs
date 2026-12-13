using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>Now playing info from librespot, updated by its events.</summary>
public sealed record SpotifyNowPlaying(
    string TrackId,
    string Name,
    string Artists,
    string Album,
    string Cover,
    int DurationMs,
    int PositionMs);

/// <summary>Holds the Spotify receiver state in memory.</summary>
public sealed class SpotifyStore
{
    private readonly object _gate = new();

    public string Status { get; private set; } = "stopped";
    public SpotifyNowPlaying? NowPlaying { get; private set; }

    public void ApplyEvent(string eventName, Dictionary<string, string> fields)
    {
        lock (_gate)
        {
            switch (eventName)
            {
                case "track_changed":
                    NowPlaying = new SpotifyNowPlaying(
                        fields.GetValueOrDefault("trackId", ""),
                        fields.GetValueOrDefault("name", ""),
                        fields.GetValueOrDefault("artists", "").Replace("|", "\n"),
                        fields.GetValueOrDefault("album", ""),
                        FirstCover(fields.GetValueOrDefault("covers", "")),
                        ParseInt(fields.GetValueOrDefault("durationMs", "0")),
                        0);
                    Status = "loading";
                    break;
                case "playing":
                    Status = "playing";
                    if (NowPlaying != null)
                    {
                        NowPlaying = NowPlaying with { PositionMs = ParseInt(fields.GetValueOrDefault("positionMs", "0")) };
                    }
                    break;
                case "paused":
                    Status = "paused";
                    if (NowPlaying != null)
                    {
                        NowPlaying = NowPlaying with { PositionMs = ParseInt(fields.GetValueOrDefault("positionMs", "0")) };
                    }
                    break;
                case "stopped":
                case "session_disconnected":
                    Status = "stopped";
                    NowPlaying = null;
                    break;
                case "seeked":
                case "position_correction":
                    if (NowPlaying != null)
                    {
                        NowPlaying = NowPlaying with { PositionMs = ParseInt(fields.GetValueOrDefault("positionMs", "0")) };
                    }
                    break;
            }
        }
    }

    private static int ParseInt(string value) =>
        int.TryParse(value, out var n) ? n : 0;

    private static string FirstCover(string covers) =>
        covers.Split('|', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";
}
