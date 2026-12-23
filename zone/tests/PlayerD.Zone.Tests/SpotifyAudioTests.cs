using Xunit;
using Microsoft.Extensions.Logging.Abstractions;

namespace PlayerD.Zone.Tests;

public class SpotifyAudioTests
{
    [Fact]
    public async Task Reader_StopsReadingUntilPlaybackConsumes()
    {
        // Ten seconds of stereo 16-bit 44.1 kHz, far more than the buffer holds.
        var path = Path.GetTempFileName();
        await File.WriteAllBytesAsync(path, new byte[44100 * 4 * 10]);
        using var audio = new SpotifyAudio(path, 48000, "Test", NullLogger.Instance);
        audio.Start();
        await Task.Delay(500);
        var full = audio.BufferedFrames;

        Assert.InRange(full, 1, 44100);

        // A muted zone still consumes, so librespot keeps real time.
        var left = new float[1024];
        var right = new float[1024];
        for (var i = 0; i < 100; i++)
        {
            audio.MixInto(left, right, 1024, 0);
            await Task.Delay(5);
        }
        await Task.Delay(200);

        Assert.InRange(audio.BufferedFrames, 1, 44100);
        audio.Stop();
        File.Delete(path);
    }
}
