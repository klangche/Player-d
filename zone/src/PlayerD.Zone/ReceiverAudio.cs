using System.Diagnostics;
using System.Runtime.InteropServices;

namespace PlayerD.Zone;

/// <summary>
/// One receiver (librespot or shairport-sync) for one zone. The receiver
/// writes stereo 16-bit 44.1 kHz samples to a named pipe (the default of
/// both); this class reads them at playback speed and resamples them to the
/// zone rate.
/// </summary>
public sealed class ReceiverAudio : IDisposable
{
    private const int SourceRate = 44100;
    // A quarter second. A pipe has no clock of its own: the receiver runs as
    // fast as the pipe is read, so playback has to set the pace.
    private const int MaxBufferedFrames = SourceRate / 4;

    private readonly string _fifoPath;
    private readonly int _zoneRate;
    private readonly ProcessStartInfo? _start;
    private readonly ILogger _log;
    private readonly object _gate = new();
    private readonly List<float> _samples = new();
    private double _position;
    private Process? _process;
    private volatile bool _stopped;

    public ReceiverAudio(string fifoPath, int zoneRate, ILogger log, ProcessStartInfo? start = null)
    {
        _fifoPath = fifoPath;
        _zoneRate = zoneRate <= 0 ? 48000 : zoneRate;
        _log = log;
        _start = start;
    }

    public bool Running => _process is { HasExited: false };

    public int BufferedFrames
    {
        get { lock (_gate) { return _samples.Count / 2 - (int)_position; } }
    }

    public void Start()
    {
        _stopped = false;
        if (!OperatingSystem.IsWindows() && !File.Exists(_fifoPath) && mkfifo(_fifoPath, 0x180) != 0)
        {
            _log.LogError("Could not create the pipe {Path}", _fifoPath);
        }
        if (_start is not null)
        {
            try
            {
                _process = Process.Start(_start);
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Could not start {Receiver}", _start.FileName);
            }
        }
        new Thread(ReaderLoop) { IsBackground = true, Name = "receiver-reader" }.Start();
    }

    public void Stop()
    {
        _stopped = true;
        try { _process?.Kill(entireProcessTree: true); } catch { }
        try { _process?.WaitForExit(2000); } catch { }
    }

    public void Dispose() => Stop();

    /// <summary>
    /// Adds the resampled audio to the left/right bus. It consumes even at
    /// gain 0, so a muted receiver keeps real time.
    /// </summary>
    public void MixInto(float[] left, float[] right, int frames, double gain)
    {
        if (frames <= 0) return;
        lock (_gate)
        {
            int inputFrames = _samples.Count / 2;
            if (inputFrames < 2) return;
            double step = SourceRate / (double)_zoneRate;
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
        var buf = new byte[8192];
        while (!_stopped)
        {
            try
            {
                using var fs = new FileStream(_fifoPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                // Bytes of a frame that the last read cut in half.
                var carry = 0;
                while (!_stopped)
                {
                    if (BufferedFrames >= MaxBufferedFrames)
                    {
                        Thread.Sleep(5);
                        continue;
                    }
                    int n = fs.Read(buf, carry, buf.Length - carry);
                    if (n <= 0)
                    {
                        Thread.Sleep(10);
                        continue;
                    }
                    var total = carry + n;
                    var whole = total - total % 4;
                    lock (_gate)
                    {
                        for (int i = 0; i < whole; i += 2)
                        {
                            _samples.Add(BitConverter.ToInt16(buf, i) / 32768f);
                        }
                    }
                    carry = total - whole;
                    Array.Copy(buf, whole, buf, 0, carry);
                }
            }
            catch (Exception ex)
            {
                if (!_stopped)
                {
                    _log.LogDebug(ex, "Receiver pipe read failed; retrying");
                }
                Thread.Sleep(1000);
            }
        }
    }

    [DllImport("libc", SetLastError = true)]
    private static extern int mkfifo(string path, uint mode);
}
