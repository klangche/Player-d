using System.Diagnostics;

namespace PlayerD.Zone;

/// <summary>
/// Runs shairport-sync as an AirPlay 2 receiver and feeds its PCM into
/// the zone mixer. shairport-sync writes stereo 32-bit 48 kHz samples to
/// a named pipe; this class reads them and resamples to the zone rate.
/// </summary>
public sealed class AirplayAudio : IDisposable
{
    private const int AirplayRate = 48000;

    private readonly string _fifoPath;
    private readonly int _zoneRate;
    private readonly string _zoneName;
    private readonly ILogger _log;
    private readonly object _gate = new();
    private readonly List<float> _samples = new();
    private double _position;
    private Thread? _reader;
    private Process? _process;
    private volatile bool _stopped;

    public AirplayAudio(string fifoPath, int zoneRate, string zoneName, ILogger log)
    {
        _fifoPath = fifoPath;
        _zoneRate = zoneRate <= 0 ? 48000 : zoneRate;
        _zoneName = zoneName;
        _log = log;
    }

    public bool Running => _process is { HasExited: false };

    public void Start()
    {
        _stopped = false;
        try
        {
            var psi = new ProcessStartInfo("shairport-sync")
            {
                Arguments = $"--name \"{_zoneName}\" -o pipe -- {_fifoPath}",
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            _process = Process.Start(psi);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Could not start shairport-sync");
        }

        _reader = new Thread(ReaderLoop) { IsBackground = true, Name = "airplay-reader" };
        _reader.Start();
    }

    public void Stop()
    {
        _stopped = true;
        try { _process?.Kill(entireProcessTree: true); } catch { }
        try { _process?.WaitForExit(2000); } catch { }
    }

    public void Dispose() => Stop();

    /// <summary>Mixes resampled AirPlay audio into the left/right bus.</summary>
    public void MixInto(float[] left, float[] right, int frames, double gain)
    {
        if (gain == 0 || frames <= 0) return;
        lock (_gate)
        {
            int inputFrames = _samples.Count / 2;
            if (inputFrames < 2) return;
            double step = AirplayRate / (double)_zoneRate;
            for (int i = 0; i < frames; i++)
            {
                int idx = (int)_position;
                double frac = _position - idx;
                if (idx + 1 >= inputFrames) break;
                float l0 = _samples[idx * 2];
                float l1 = _samples[(idx + 1) * 2];
                float r0 = _samples[idx * 2 + 1];
                float r1 = _samples[(idx + 1) * 2 + 1];
                float l = l0 + (float)((l1 - l0) * frac);
                float r = r0 + (float)((r1 - r0) * frac);
                left[i] += (float)(l * gain);
                right[i] += (float)(r * gain);
                _position += step;
            }
            int consumed = (int)_position;
            if (consumed > 1024 && consumed * 2 <= _samples.Count)
            {
                _samples.RemoveRange(0, consumed * 2);
                _position -= consumed;
            }
        }
    }

    private void ReaderLoop()
    {
        while (!_stopped)
        {
            try
            {
                using var fs = new FileStream(_fifoPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                var buf = new byte[8192];
                while (!_stopped)
                {
                    int n = fs.Read(buf, 0, buf.Length);
                    if (n <= 0)
                    {
                        Thread.Sleep(10);
                        continue;
                    }
                    lock (_gate)
                    {
                        // S32 LE stereo: 4 bytes per sample, 8 bytes per frame.
                        for (int i = 0; i + 7 < n; i += 8)
                        {
                            int li = BitConverter.ToInt32(buf, i);
                            int ri = BitConverter.ToInt32(buf, i + 4);
                            _samples.Add(li / 2147483648f);
                            _samples.Add(ri / 2147483648f);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                if (!_stopped)
                {
                    _log.LogDebug(ex, "AirPlay FIFO read failed; retrying");
                }
                Thread.Sleep(1000);
            }
        }
    }
}
