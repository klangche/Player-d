using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class DanteStoreTests : IDisposable
{
    private readonly string _dir;
    private readonly string _path;

    public DanteStoreTests()
    {
        _dir = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_dir);
        _path = Path.Combine(_dir, "dante.json");
    }

    public void Dispose()
    {
        try { Directory.Delete(_dir, true); } catch { }
    }

    [Fact]
    public void Devices_and_maps_survive_a_restart()
    {
        var store = new DanteStore(_path);
        Assert.Null(store.AddDevice(new DanteDevice { Name = "DANTE-T1", Ip = "192.168.10.30", RxChannels = 4 }));
        var id = store.Current.Devices[0].Id;
        Assert.Null(store.MapSpeaker(new DanteMap { DeviceId = id, Channel = 1, ZoneName = "showroom", Label = "Front", Layout = "stereo" }));

        var second = new DanteStore(_path);

        Assert.Single(second.Current.Devices);
        Assert.Equal("DANTE-T1", second.Current.Devices[0].Name);
        Assert.Single(second.Current.Patch);
        Assert.Equal("showroom", second.Current.Patch[0].ZoneName);
        Assert.Equal("stereo", second.Current.Patch[0].Layout);
    }

    [Fact]
    public void One_speaker_per_rx_channel()
    {
        var store = new DanteStore(_path);
        store.AddDevice(new DanteDevice { Name = "DANTE-T2", Ip = "192.168.10.31", RxChannels = 4 });
        var id = store.Current.Devices[0].Id;
        Assert.Null(store.MapSpeaker(new DanteMap { DeviceId = id, Channel = 1, ZoneName = "showroom", Label = "A" }));

        var error = store.MapSpeaker(new DanteMap { DeviceId = id, Channel = 1, ZoneName = "kitchen", Label = "B" });

        Assert.NotNull(error);
        Assert.Single(store.Current.Patch);
    }

    [Fact]
    public void Moving_a_map_keeps_one_row()
    {
        var store = new DanteStore(_path);
        store.AddDevice(new DanteDevice { Name = "DANTE-T3", Ip = "192.168.10.32", RxChannels = 4 });
        var id = store.Current.Devices[0].Id;
        store.MapSpeaker(new DanteMap { DeviceId = id, Channel = 1, ZoneName = "showroom", Label = "A" });
        var row = store.Current.Patch[0];

        Assert.Null(store.MapSpeaker(row with { ZoneName = "kitchen" }));

        Assert.Single(store.Current.Patch);
        Assert.Equal("kitchen", store.Current.Patch[0].ZoneName);
    }

    [Fact]
    public void Removing_a_device_removes_its_maps()
    {
        var store = new DanteStore(_path);
        store.AddDevice(new DanteDevice { Name = "DANTE-T4", Ip = "192.168.10.33", RxChannels = 2 });
        var id = store.Current.Devices[0].Id;
        store.MapSpeaker(new DanteMap { DeviceId = id, Channel = 1, ZoneName = "showroom", Label = "A" });

        Assert.True(store.RemoveDevice(id));

        Assert.Empty(store.Current.Devices);
        Assert.Empty(store.Current.Patch);
    }

    [Fact]
    public void A_speaker_keeps_its_output_channel_when_others_change()
    {
        var store = new DanteStore(_path);
        store.AddDevice(new DanteDevice { Name = "DANTE-T5", RxChannels = 8 });
        var id = store.Current.Devices[0].Id;
        store.MapSpeaker(new DanteMap { DeviceId = id, Channel = 1, ZoneName = "kitchen", Label = "A", Layout = "stereo" });
        store.MapSpeaker(new DanteMap { DeviceId = id, Channel = 3, ZoneName = "showroom", Label = "B" });
        var first = store.Current.Patch[0];
        var second = store.Current.Patch[1];

        store.UnmapSpeaker(first.Id);
        store.MapSpeaker(new DanteMap { DeviceId = id, Channel = 5, ZoneName = "showroom", Label = "C" });

        Assert.Equal(2, second.Output);
        Assert.Equal(2, store.Current.Patch.Single(row => row.Label == "B").Output);
        Assert.Equal(0, store.Current.Patch.Single(row => row.Label == "C").Output);
    }
}
