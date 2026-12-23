using Xunit;
using Microsoft.Extensions.Logging.Abstractions;

namespace PlayerD.Zone.Tests;

public class SpotifyAudioTests
{
    [Fact]
    public async Task Reader_StopsReadingUntilPlaybackConsumes()
    {
        // One second of silence, then one second of signal (stereo 16-bit
        // 44.1 kHz), far more than the buffer holds.
        var path = Path.GetTempFileName();
        var pcm = new byte[44100 * 4 * 2];
        for (var i = 44100 * 4; i < pcm.Length; i += 2) pcm[i + 1] = 0x40;
        await File.WriteAllBytesAsync(path, pcm);
        using var audio = new SpotifyAudio(path, 48000, "Test", NullLogger.Instance);
        audio.Start();
        await Task.Delay(500);

        Assert.InRange(audio.BufferedFrames, 1, 44100);

        // A muted zone still consumes, so librespot keeps real time: about
        // 1.3 s of muted playback passes the silence.
        var left = new float[1024];
        var right = new float[1024];
        for (var i = 0; i < 60; i++)
        {
            audio.MixInto(left, right, 1024, 0);
            await Task.Delay(10);
        }
        audio.MixInto(left, right, 1024, 1);

        Assert.True(left[0] > 0, "Muted playback did not move past the silence.");
        audio.Stop();
        File.Delete(path);
    }
}
