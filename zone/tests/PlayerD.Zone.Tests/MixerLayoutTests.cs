using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class MixerLayoutTests
{
    private static ZoneSettings Zone(int channels = 2, params string[] speakers) =>
        new("Kitchen", "pd-kitchen", channels, speakers.Length == 0 ? new[] { "Main" } : speakers, 8080);

    [Fact]
    public void Patch_rows_become_speaker_slots()
    {
        var patch = new List<DanteMap>
        {
            new() { Id = "a", ZoneName = "Kitchen", Label = "Front", Layout = "stereo" },
            new() { Id = "b", ZoneName = "kitchen", Label = "Sub", Layout = "mono-lr" },
        };

        var layout = MixerLayout.From(Zone(4, "Front", "Sub"), patch, 2, 48000);

        Assert.Equal(4, layout.TxChannels);
        Assert.Equal(2, layout.RxChannels);
        Assert.Equal(2, layout.Speakers.Count);
        Assert.Equal(0, layout.Speakers[0].StartChannel);
        Assert.Equal(2, layout.Speakers[1].StartChannel);
        Assert.Equal("pd-kitchen", layout.DeviceName);
    }

    [Fact]
    public void Without_a_patch_the_yaml_speakers_are_mono()
    {
        var layout = MixerLayout.From(Zone(2, "Left", "Right"), new List<DanteMap>(), 2, 48000);

        Assert.Equal(2, layout.Speakers.Count);
        Assert.All(layout.Speakers, speaker => Assert.Equal(1, speaker.Channels));
        Assert.Equal("yaml-0", layout.Speakers[0].Id);
        Assert.Equal(1, layout.Speakers[1].StartChannel);
    }

    [Fact]
    public void A_speaker_that_does_not_fit_is_left_out()
    {
        var patch = new List<DanteMap>
        {
            new() { Id = "a", ZoneName = "Kitchen", Label = "Front", Layout = "stereo" },
            new() { Id = "b", ZoneName = "Kitchen", Label = "Sub", Layout = "mono-lr" },
        };

        var layout = MixerLayout.From(Zone(2), patch, 2, 48000);

        Assert.Single(layout.Speakers);
        Assert.Equal(2, layout.TxChannels);
    }
}
