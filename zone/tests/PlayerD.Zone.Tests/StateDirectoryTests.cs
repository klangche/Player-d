using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class StateDirectoryTests
{
    [Fact]
    public void Configured_folder_wins()
    {
        Assert.Equal("/srv/zone-state", StateDirectory.Resolve(" /srv/zone-state ", "/config"));
    }

    [Fact]
    public void Legacy_folder_is_used_when_it_exists()
    {
        var legacy = Directory.CreateTempSubdirectory("pd-legacy-").FullName;
        try
        {
            Assert.Equal(legacy, StateDirectory.Resolve(null, legacy));
        }
        finally
        {
            Directory.Delete(legacy);
        }
    }

    [Fact]
    public void Default_folder_is_used_when_there_is_no_legacy_folder()
    {
        var missing = Path.Combine(Path.GetTempPath(), $"pd-missing-{Guid.NewGuid():N}");

        Assert.Equal(StateDirectory.Default, StateDirectory.Resolve(null, missing));
        Assert.Equal(StateDirectory.Default, StateDirectory.Resolve("  ", missing));
    }
}
