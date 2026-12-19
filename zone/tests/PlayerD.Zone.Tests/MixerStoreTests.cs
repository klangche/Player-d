using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class MixerStoreTests
{
    private static string TempFile() =>
        Path.Combine(Path.GetTempPath(), $"player-d-mixer-{Guid.NewGuid():N}.json");

    [Fact]
    public void Defaults_have_the_dante_source_and_the_master()
    {
        var path = TempFile();
        try
        {
            var store = new MixerStore(path);

            Assert.Equal(-12, store.Current.Master);
            Assert.Equal(-12, store.Current.Source("dante").Level);
            Assert.Equal(0, store.Current.Speaker("sp-1").Level);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void Levels_are_clamped_and_saved()
    {
        var path = TempFile();
        try
        {
            var store = new MixerStore(path);
            var saved = store.Replace(new MixerState
            {
                Master = -200,
                Sources = new() { ["dante"] = new MixerLevel { Level = 20 } },
                Speakers = new() { ["sp-1"] = new MixerLevel { Level = -200, Muted = true } },
            });

            Assert.Equal(-60, saved.Master);
            Assert.Equal(0, saved.Sources["dante"].Level);
            Assert.Equal(-60, saved.Speakers["sp-1"].Level);
            Assert.True(saved.Speakers["sp-1"].Muted);

            var reloaded = new MixerStore(path);
            Assert.Equal(-60, reloaded.Current.Master);
            Assert.True(reloaded.Current.Speaker("sp-1").Muted);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void Matrix_routes_are_cleaned_saved_and_reloaded()
    {
        var path = TempFile();
        try
        {
            var store = new MixerStore(path);
            var saved = store.Replace(new MixerState
            {
                Matrix = new()
                {
                    new MixerRoute { Input = 2, Output = 3, Level = -6 },
                    new MixerRoute { Input = 0, Output = 1, Level = -6 },
                    new MixerRoute { Input = 1, Output = 257, Level = -6 },
                    new MixerRoute { Input = 1, Output = 1, Level = 20 },
                    new MixerRoute { Input = 1, Output = 1, Level = -100, Muted = true },
                    new MixerRoute { Input = 256, Output = 256, Level = -3 },
                },
            });

            Assert.Equal(3, saved.Matrix.Count);
            Assert.Equal(1, saved.Matrix[0].Input);
            Assert.Equal(1, saved.Matrix[0].Output);
            Assert.Equal(-60, saved.Matrix[0].Level);
            Assert.True(saved.Matrix[0].Muted);
            Assert.Equal(256, saved.Matrix[2].Input);
            Assert.Equal(-3, saved.Matrix[2].Level);

            var reloaded = new MixerStore(path);
            Assert.Equal(3, reloaded.Current.Matrix.Count);
            Assert.Equal(2, reloaded.Current.Matrix[1].Input);
        }
        finally
        {
            File.Delete(path);
        }
    }
}
