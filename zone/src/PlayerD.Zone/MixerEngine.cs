using System.Runtime.InteropServices;

namespace PlayerD.Zone;

/// <summary>
/// Reads the Dante inputs (RX) and writes the mixed audio to the
/// speaker outputs (TX) of the Inferno ALSA device. One process holds
/// both directions, so the zone is one Dante device.
/// </summary>
public sealed class MixerEngine : IDisposable
{
    private const string Alsa = "libasound.so.2";
    private const int Playback = 0;
    private const int Capture = 1;
    // snd_pcm_format_t SND_PCM_FORMAT_S32_LE
    private const int FormatS32Le = 10;
    // snd_pcm_access_t SND_PCM_ACCESS_RW_INTERLEAVED
    private const int AccessRwInterleaved = 3;
    private const int PeriodFrames = 1024;

    private readonly MixerStore _store;
    private readonly LevelsStore _levels;
    private readonly Func<SiteLayout> _layout;
    private readonly ILogger _log;
    private readonly SpotifyAudio? _spotify;
    private readonly AirplayAudio? _airplay;
    private readonly object _gate = new();
    private CancellationTokenSource? _cts;
    private Task? _task;
    private volatile bool _running;
    private string? _error;

    public MixerEngine(MixerStore store, LevelsStore levels, Func<SiteLayout> layout, ILogger log, SpotifyAudio? spotify = null, AirplayAudio? airplay = null)
    {
        _store = store;
        _levels = levels;
        _layout = layout;
        _log = log;
        _spotify = spotify;
        _airplay = airplay;
    }

    public bool Running => _running;

    public string? Error => _error;

    public void Start()
    {
        lock (_gate)
        {
            if (_task != null)
            {
                return;
            }
            _cts = new CancellationTokenSource();
            var token = _cts.Token;
            _task = Task.Run(() => RunAsync(token), CancellationToken.None);
        }
    }

    public void Stop()
    {
        Task? task;
        lock (_gate)
        {
            _cts?.Cancel();
            task = _task;
        }
        try
        {
            task?.Wait(TimeSpan.FromSeconds(3));
        }
        catch (AggregateException)
        {
            // The audio task is stopping; nothing to do.
        }
    }

    /// <summary>Stops and starts again, for a changed channel layout.</summary>
    public void Restart()
    {
        Stop();
        lock (_gate)
        {
            _task = null;
            _cts = null;
        }
        Start();
    }

    public void Dispose() => Stop();

    private void RunAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            RunOnce(token);
            // A failed open or a lost device: try again in a moment.
            if (token.WaitHandle.WaitOne(TimeSpan.FromSeconds(5)))
            {
                return;
            }
        }
    }

    private void RunOnce(CancellationToken token)
    {
        IntPtr capture = IntPtr.Zero;
        IntPtr playback = IntPtr.Zero;
        try
        {
            var layout = _layout();
            Environment.SetEnvironmentVariable("INFERNO_NAME", layout.DeviceName);
            Environment.SetEnvironmentVariable("INFERNO_RX_CHANNELS", layout.RxChannels.ToString());
            Environment.SetEnvironmentVariable("INFERNO_TX_CHANNELS", layout.TxChannels.ToString());
            Environment.SetEnvironmentVariable("INFERNO_SAMPLE_RATE", layout.SampleRate.ToString());

            if (layout.RxChannels > 0)
            {
                Check(snd_pcm_open(out capture, "inferno", Capture, 0), "open the Dante input");
                Check(
                    snd_pcm_set_params(
                        capture,
                        FormatS32Le,
                        AccessRwInterleaved,
                        (uint)layout.RxChannels,
                        (uint)layout.SampleRate,
                        0,
                        100000),
                    "set the Dante input format");
            }

            if (layout.TxChannels > 0)
            {
                Check(snd_pcm_open(out playback, "inferno", Playback, 0), "open the speaker output");
                Check(
                    snd_pcm_set_params(
                        playback,
                        FormatS32Le,
                        AccessRwInterleaved,
                        (uint)layout.TxChannels,
                        (uint)layout.SampleRate,
                        0,
                        100000),
                    "set the speaker output format");
            }

            _running = true;
            _error = null;
            _log.LogInformation(
                "Dante audio running: {Rx} input channels, {Tx} speaker channels, {Zones} zones at {Rate} Hz",
                layout.RxChannels,
                layout.TxChannels,
                layout.Zones.Count,
                layout.SampleRate);

            var rxBytes = new byte[PeriodFrames * Math.Max(1, layout.RxChannels) * 4];
            var txBytes = new byte[PeriodFrames * Math.Max(1, layout.TxChannels) * 4];
            var left = new float[PeriodFrames];
            var right = new float[PeriodFrames];
            var txBus = new float[PeriodFrames * Math.Max(1, layout.TxChannels)];
            // The zone that owns each TX channel, or -1 for an unowned slot.
            var owner = new int[Math.Max(1, layout.TxChannels)];
            Array.Fill(owner, -1);
            for (var z = 0; z < layout.Zones.Count; z++)
            {
                foreach (var speaker in layout.Zones[z].Speakers)
                {
                    for (var channel = speaker.StartChannel; channel < speaker.StartChannel + speaker.Channels && channel < layout.TxChannels; channel++)
                    {
                        if (channel >= 0)
                        {
                            owner[channel] = z;
                        }
                    }
                }
            }

            while (!token.IsCancellationRequested)
            {
                var frames = PeriodFrames;
                if (capture != IntPtr.Zero)
                {
                    var got = snd_pcm_readi(capture, rxBytes, PeriodFrames);
                    if (got < 0)
                    {
                        Recover(capture, (int)got);
                        continue;
                    }
                    frames = (int)got;
                    if (frames == 0)
                    {
                        continue;
                    }
                }
                else
                {
                    Thread.Sleep((int)(1000.0 * PeriodFrames / layout.SampleRate));
                }

                Array.Clear(left);
                Array.Clear(right);
                Array.Clear(txBus);
                var state = _store.Current;
                var levels = _levels.Current;
                var routes = state.Matrix ?? new List<MixerRoute>();
                var mixes = new ZoneMix[layout.Zones.Count];
                var primary = -1;
                for (var z = 0; z < layout.Zones.Count; z++)
                {
                    mixes[z] = ZoneMix.For(layout.Zones[z], levels, state);
                    if (layout.Zones[z].Primary)
                    {
                        primary = z;
                    }
                }

                // Local receivers feed the primary zone only. Other zones get
                // audio from the Dante matrix until they have their own receivers.
                if (_spotify != null)
                {
                    var spotify = primary >= 0 ? mixes[primary].Source("spotify") : state.Source("spotify");
                    var master = primary >= 0 ? mixes[primary].Master : state.Master;
                    var muted = primary >= 0 ? mixes[primary].Muted : state.Muted;
                    var spotifyGain = MixerMath.SourceGain(master, spotify.Level, muted || spotify.Muted);
                    _spotify.MixInto(left, right, frames, spotifyGain);
                }

                if (_airplay != null)
                {
                    var airplay = primary >= 0 ? mixes[primary].Source("airplay") : state.Source("airplay");
                    var master = primary >= 0 ? mixes[primary].Master : state.Master;
                    var muted = primary >= 0 ? mixes[primary].Muted : state.Muted;
                    var airplayGain = MixerMath.SourceGain(master, airplay.Level, muted || airplay.Muted);
                    _airplay.MixInto(left, right, frames, airplayGain);
                }

                if (playback == IntPtr.Zero)
                {
                    continue;
                }

                if (primary >= 0)
                {
                    var mix = mixes[primary];
                    foreach (var speaker in layout.Zones[primary].Speakers)
                    {
                        var level = mix.Speaker(speaker.Id);
                        var gain = MixerMath.SpeakerGain(mix.Master, level.Level, mix.Muted || level.Muted);
                        MixerMath.AddStereoToOutput(
                            txBus,
                            frames,
                            layout.TxChannels,
                            speaker.StartChannel,
                            speaker.Channels,
                            left,
                            right,
                            gain);
                    }
                }

                // The matrix is the only Dante input path: no route means
                // no Dante input reaches that output. A route is capped by
                // the master level and mute of the zone that owns its output.
                if (capture != IntPtr.Zero)
                {
                    foreach (var route in routes)
                    {
                        var output = route.Output - 1;
                        double gain;
                        if (output >= 0 && output < owner.Length && owner[output] >= 0)
                        {
                            var mix = mixes[owner[output]];
                            gain = MixerMath.Gain(mix.Master, route.Level, 0, mix.Muted || route.Muted);
                        }
                        else
                        {
                            gain = MixerMath.Gain(state.Master, route.Level, 0, state.Muted || route.Muted);
                        }
                        MixerMath.AddInputToOutput(
                            txBus,
                            rxBytes,
                            frames,
                            layout.RxChannels,
                            route.Input - 1,
                            layout.TxChannels,
                            output,
                            gain);
                    }
                }

                Array.Clear(txBytes);
                MixerMath.WriteBus(txBytes, txBus, frames, layout.TxChannels);
                var wrote = snd_pcm_writei(playback, txBytes, (ulong)frames);
                if (wrote < 0)
                {
                    Recover(playback, (int)wrote);
                }
            }
        }
        catch (Exception ex)
        {
            _error = ex.Message;
            _log.LogError(ex, "Dante audio stopped; retrying in 5 seconds");
        }
        finally
        {
            _running = false;
            if (playback != IntPtr.Zero)
            {
                snd_pcm_drain(playback);
                snd_pcm_close(playback);
            }
            if (capture != IntPtr.Zero)
            {
                snd_pcm_close(capture);
            }
        }
    }

    private static void Check(int result, string what)
    {
        if (result < 0)
        {
            throw new InvalidOperationException($"{what} failed: {ErrorText(result)}");
        }
    }

    private static void Recover(IntPtr pcm, int error)
    {
        snd_pcm_recover(pcm, error, 1);
    }

    private static string ErrorText(int error)
    {
        var text = snd_strerror(error);
        return Marshal.PtrToStringAnsi(text) ?? $"ALSA error {error}";
    }

    [DllImport(Alsa)]
    private static extern int snd_pcm_open(out IntPtr pcm, string name, int stream, int mode);

    [DllImport(Alsa)]
    private static extern int snd_pcm_set_params(
        IntPtr pcm,
        int format,
        int access,
        uint channels,
        uint rate,
        int softResample,
        uint latency);

    [DllImport(Alsa)]
    private static extern long snd_pcm_readi(IntPtr pcm, byte[] buffer, ulong frames);

    [DllImport(Alsa)]
    private static extern long snd_pcm_writei(IntPtr pcm, byte[] buffer, ulong frames);

    [DllImport(Alsa)]
    private static extern int snd_pcm_recover(IntPtr pcm, int error, int silent);

    [DllImport(Alsa)]
    private static extern int snd_pcm_drain(IntPtr pcm);

    [DllImport(Alsa)]
    private static extern int snd_pcm_close(IntPtr pcm);

    [DllImport(Alsa)]
    private static extern IntPtr snd_strerror(int error);
}
