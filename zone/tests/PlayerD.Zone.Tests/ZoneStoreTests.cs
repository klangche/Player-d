using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class ZoneStoreTests : IDisposable
{
    private readonly string _dir;
    private readonly string _path;

    public ZoneStoreTests()
    {
        _dir = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_dir);
        _path = Path.Combine(_dir, "zone.json");
    }

    public void Dispose()
    {
        try { Directory.Delete(_dir, true); } catch { }
    }

    [Fact]
    public void First_start_uses_the_yaml_seed_and_writes_the_file()
    {
        var seed = new ZoneSettings("Kitchen", "pd-kitchen", 8, new[] { "Ceiling L" }, 8080);
        var store = new ZoneStore(_path, seed);

        Assert.Equal("Kitchen", store.Current.Name);
        Assert.Equal(8, store.Current.Channels);
        Assert.True(File.Exists(_path));
    }

    [Fact]
    public void Second_start_loads_the_saved_file_not_the_seed()
    {
        var first = new ZoneStore(_path, new ZoneSettings("Kitchen", "pd-kitchen", 8, new[] { "Ceiling L" }, 8080));
        first.Update(new ZoneSettings("Bar", "pd-bar", 2, new[] { "Main" }, 8080));

        var second = new ZoneStore(_path, new ZoneSettings("Ignored", "pd-ignored", 99, new[] { "Nope" }, 9999));

        Assert.Equal("Bar", second.Current.Name);
        Assert.Equal("pd-bar", second.Current.DanteName);
        Assert.Equal(2, second.Current.Channels);
        Assert.Equal(new[] { "Main" }, second.Current.Speakers);
        // Port comes from the saved file (seeded from YAML at first start).
        Assert.Equal(8080, second.Current.Port);
    }
}
