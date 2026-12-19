using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class ZoneMixTests
{
    private static ZoneAudio Primary() => new("showroom", "Showroom", true, new List<SpeakerOut>());
    private static ZoneAudio Other() => new("kitchen", "Kitchen", false, new List<SpeakerOut>());

    [Fact]
    public void Saved_levels_are_used_for_a_zone_by_slug_or_name()
    {
        var levels = new LevelsState
        {
            Zones = new Dictionary<string, ZoneLevels>
            {
                ["kitchen"] = new()
                {
                    Master = -20,
                    Muted = true,
                    Active = "airplay",
                    Sources = new() { ["dante"] = new MixerLevel { Level = -30 } },
                    Speakers = new() { ["sp-p1"] = new MixerLevel { Level = -40, Muted = true } },
                },
            },
        };

        var mix = ZoneMix.For(Other(), levels, new MixerState());

        Assert.Equal(-20, mix.Master);
        Assert.True(mix.Muted);
        Assert.Equal(-30, mix.Source("dante").Level);
        Assert.Equal(-40, mix.Speaker("p1").Level);
        Assert.True(mix.Speaker("p1").Muted);
        Assert.Equal("airplay", mix.Active);
    }

    [Fact]
    public void Primary_falls_back_to_the_mixer_state()
    {
        var mixer = new MixerState
        {
            Master = -18,
            Muted = true,
            Sources = new() { ["spotify"] = new MixerLevel { Level = -24 } },
            Speakers = new() { ["p1"] = new MixerLevel { Level = -35 } },
        };

        var mix = ZoneMix.For(Primary(), new LevelsState(), mixer);

        Assert.Equal(-18, mix.Master);
        Assert.True(mix.Muted);
        Assert.Equal(-24, mix.Source("spotify").Level);
        Assert.Equal(-35, mix.Speaker("p1").Level);
        Assert.Equal(-35, mix.Speaker("sp-p1").Level);
    }

    [Fact]
    public void Other_zones_get_the_defaults_when_nothing_is_saved()
    {
        var mix = ZoneMix.For(Other(), new LevelsState(), new MixerState { Master = -5, Muted = true });

        Assert.Equal(-12, mix.Master);
        Assert.False(mix.Muted);
        Assert.Equal(-18, mix.Source("spotify").Level);
        Assert.Equal(0, mix.Speaker("p1").Level);
        Assert.Equal(-12, mix.Source("dante").Level);
    }
}
