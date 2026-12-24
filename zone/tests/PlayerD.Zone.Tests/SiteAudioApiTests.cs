using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace PlayerD.Zone.Tests;

public class SiteAudioApiTests
{
    private record MixerLevel(int Level, bool Muted);
    private record Route(int Input, int Output, int Level, bool Muted);
    private record State(int Master, bool Muted, Dictionary<string, MixerLevel> Sources, Dictionary<string, MixerLevel> Speakers, List<Route> Matrix);
    private record Speaker(string Id, string Label, int Channels, int StartChannel);
    private record ZoneAudio(string Slug, string Name, bool Primary, List<Speaker> Speakers);
    private record Layout(List<Speaker> Speakers, List<ZoneAudio> Zones, int TxChannels, int RxChannels, string DeviceName);
    private record Audio(bool Running);
    private record Mixer(State State, Layout Layout, Audio Audio);

    [Fact]
    public async Task One_app_returns_all_zones_and_their_tx_slots()
    {
        using var factory = new ZoneAppFactory();
        var client = factory.CreateSignedInClient();

        var places = await client.PutAsJsonAsync("/api/places", new
        {
            zones = new[]
            {
                new { slug = "zone", building = "Main", floor = "Ground", room = "Showroom", zone = "Zone", map = "", direction = "east", x = (double?)null, y = (double?)null },
                new { slug = "kitchen", building = "Main", floor = "Ground", room = "Kitchen", zone = "Kitchen", map = "", direction = "east", x = (double?)null, y = (double?)null },
            },
            plans = Array.Empty<object>(),
        });
        Assert.Equal(HttpStatusCode.OK, places.StatusCode);

        var device = await client.PostAsJsonAsync("/api/dante/devices", new { name = "Amp-1", ip = "192.168.1.20", rxChannels = 8 });
        Assert.Equal(HttpStatusCode.OK, device.StatusCode);
        var deviceId = (await device.Content.ReadFromJsonAsync<List<Dictionary<string, object>>>())![0]["id"]!.ToString();

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/dante/patch", new { deviceId, channel = 1, zoneName = "zone", label = "Front", layout = "stereo" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/dante/patch", new { deviceId, channel = 3, zoneName = "kitchen", label = "Ceiling", layout = "mono-lr" })).StatusCode);

        var mixer = await client.GetFromJsonAsync<Mixer>("/api/mixer");

        Assert.NotNull(mixer);
        Assert.Equal(2, mixer!.Layout.Zones.Count);
        var primary = mixer.Layout.Zones.Single(zone => zone.Slug == "zone");
        var kitchen = mixer.Layout.Zones.Single(zone => zone.Slug == "kitchen");
        Assert.True(primary.Primary);
        Assert.False(kitchen.Primary);
        Assert.Equal(0, primary.Speakers[0].StartChannel);
        Assert.Equal(2, kitchen.Speakers[0].StartChannel);
        Assert.Equal("Zone / Front", mixer.Layout.Speakers[0].Label);
        Assert.Equal("Kitchen / Ceiling", mixer.Layout.Speakers[1].Label);
        Assert.True(mixer.Layout.TxChannels >= 3);
        Assert.False(string.IsNullOrWhiteSpace(mixer.Layout.DeviceName));
    }
}
