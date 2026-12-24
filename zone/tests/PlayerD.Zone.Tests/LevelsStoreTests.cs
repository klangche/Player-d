using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class LevelsStoreTests
{
    private static string TempFile() =>
        Path.Combine(Path.GetTempPath(), $"player-d-levels-{Guid.NewGuid():N}.json");

    [Fact]
    public void Levels_and_the_active_source_survive_a_restart()
    {
        var path = TempFile();
        try
        {
            var store = new LevelsStore(path);
            store.Replace(new LevelsState
            {
                Zones = new Dictionary<string, ZoneLevels>
                {
                    ["showroom"] = new()
                    {
                        Master = -20,
                        Muted = true,
                        Active = "spotify",
                        Sources = new() { ["spotify"] = new MixerLevel { Level = -30, Muted = true } },
                        Speakers = new() { ["sp-front"] = new MixerLevel { Level = -40 } },
                    },
                },
            });

            var reloaded = new LevelsStore(path);

            var zone = reloaded.Current.Zones!["showroom"];
            Assert.Equal(-20, zone.Master);
            Assert.True(zone.Muted);
            Assert.Equal("spotify", zone.Active);
            Assert.Equal(-30, zone.Sources!["spotify"].Level);
            Assert.True(zone.Sources["spotify"].Muted);
            Assert.Equal(-40, zone.Speakers!["sp-front"].Level);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void Levels_are_clamped_and_an_unknown_source_falls_back()
    {
        var path = TempFile();
        try
        {
            var store = new LevelsStore(path);

            var saved = store.Replace(new LevelsState
            {
                Zones = new Dictionary<string, ZoneLevels>
                {
                    [" kitchen "] = new()
                    {
                        Master = 20,
                        Active = "radio",
                        Sources = new() { ["airplay"] = new MixerLevel { Level = -200 } },
                        Speakers = new() { ["sp-1"] = new MixerLevel { Level = 20 } },
                    },
                },
            });

            var zone = saved.Zones!["kitchen"];
            Assert.Equal(0, zone.Master);
            Assert.Equal("dante", zone.Active);
            Assert.Equal(-60, zone.Sources!["airplay"].Level);
            Assert.Equal(0, zone.Speakers!["sp-1"].Level);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void First_start_saves_an_empty_state()
    {
        var path = TempFile();
        try
        {
            var store = new LevelsStore(path);

            Assert.Empty(store.Current.Zones!);
            Assert.True(File.Exists(path));
        }
        finally
        {
            File.Delete(path);
        }
    }
}
