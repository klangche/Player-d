using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class DanteNetworkStoreTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
    private readonly string _path;
    private readonly NetworkInterfaceInfo[] _interfaces =
    {
        new("ens18", "192.168.1.10", "Up"),
        new("ens19", "192.168.10.20", "Up"),
    };

    public DanteNetworkStoreTests()
    {
        Directory.CreateDirectory(_dir);
        _path = Path.Combine(_dir, "dante-nic");
    }

    public void Dispose()
    {
        try { Directory.Delete(_dir, true); } catch { }
    }

    [Fact]
    public void First_start_uses_the_env_nic()
    {
        var store = new DanteNetworkStore(_path, "eth0", () => _interfaces);

        Assert.Equal("eth0", store.Current);
    }

    [Fact]
    public void Saved_nic_survives_a_restart()
    {
        var first = new DanteNetworkStore(_path, "eth0", () => _interfaces);
        Assert.Null(first.Save("ens19"));

        var second = new DanteNetworkStore(_path, "eth0", () => _interfaces);

        Assert.Equal("ens19", second.Current);
    }

    [Fact]
    public void Unknown_or_empty_nic_is_rejected()
    {
        var store = new DanteNetworkStore(_path, "eth0", () => _interfaces);

        Assert.Contains("required", store.Save(" "));
        Assert.Contains("not found", store.Save("ens99"));
        Assert.Equal("eth0", store.Current);
        Assert.False(File.Exists(_path));
    }
}
