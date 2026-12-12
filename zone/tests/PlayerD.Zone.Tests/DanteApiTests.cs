using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace PlayerD.Zone.Tests;

public class DanteApiTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    private record Device(string Id, string Name, string Ip, int RxChannels);
    private record Map(string Id, string DeviceId, int Channel, string ZoneName, string Label, string Layout);

    [Fact]
    public async Task A_speaker_can_be_added_and_mapped_to_a_zone()
    {
        var client = factory.CreateClient();
        var name = $"DANTE-API-{Guid.NewGuid():N}"[..20];

        // Add one Dante device = one speaker.
        var addResponse = await client.PostAsJsonAsync("/api/dante/devices", new { name, ip = "192.168.10.40", rxChannels = 4 });
        Assert.Equal(HttpStatusCode.OK, addResponse.StatusCode);
        var devices = await addResponse.Content.ReadFromJsonAsync<List<Device>>();
        var device = Assert.Single(devices!, item => item.Name == name);

        // Map Rx 2 to the Showroom zone.
        var mapResponse = await client.PostAsJsonAsync("/api/dante/patch", new
        {
            deviceId = device.Id,
            channel = 2,
            zoneName = "showroom",
            label = "Front",
            layout = "mono-lr",
        });
        Assert.Equal(HttpStatusCode.OK, mapResponse.StatusCode);
        var patch = await mapResponse.Content.ReadFromJsonAsync<List<Map>>();
        var row = Assert.Single(patch!, item => item.DeviceId == device.Id);
        Assert.Equal(2, row.Channel);
        Assert.Equal("showroom", row.ZoneName);

        // The map is saved, so a fresh read returns it.
        var getPatch = await client.GetFromJsonAsync<List<Map>>("/api/dante/patch");
        Assert.Contains(getPatch!, item => item.Id == row.Id);

        // A second speaker on the same Rx channel is rejected.
        var duplicate = await client.PostAsJsonAsync("/api/dante/patch", new { deviceId = device.Id, channel = 2, zoneName = "kitchen", label = "Other", layout = "mono-lr" });
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);

        // Unmap, then remove the speaker.
        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync($"/api/dante/patch/{row.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync($"/api/dante/devices/{device.Id}")).StatusCode);
        var after = await client.GetFromJsonAsync<List<Device>>("/api/dante/devices");
        Assert.DoesNotContain(after!, item => item.Id == device.Id);
    }
}
