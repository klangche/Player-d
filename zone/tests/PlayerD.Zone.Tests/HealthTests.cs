using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace PlayerD.Zone.Tests;

public class HealthTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    private record Health(string Status, string Version);
    private record Zone(string Name, string DanteName, int Channels, string[] Speakers, int Port);

    [Fact]
    public async Task Health_returns_ok()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/api/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var health = await response.Content.ReadFromJsonAsync<Health>();
        Assert.Equal("ok", health!.Status);
    }

    [Fact]
    public async Task Zone_returns_the_yaml_settings()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/api/zone");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var zone = await response.Content.ReadFromJsonAsync<Zone>();
        Assert.False(string.IsNullOrWhiteSpace(zone!.Name));
        Assert.True(zone.Channels >= 1);
        Assert.NotEmpty(zone.Speakers);
        Assert.True(zone.Port > 0);
    }

    [Fact]
    public async Task Zone_can_be_edited_in_the_app()
    {
        var client = factory.CreateClient();

        // Update the zone settings in the app (PUT /api/zone).
        var update = new { name = "Kitchen", danteName = "pd-kitchen", channels = 8, speakers = new[] { "Ceiling L", "Ceiling R" } };
        var putResponse = await client.PutAsJsonAsync("/api/zone", update);

        Assert.Equal(HttpStatusCode.OK, putResponse.StatusCode);
        var updated = await putResponse.Content.ReadFromJsonAsync<Zone>();
        Assert.Equal("Kitchen", updated!.Name);
        Assert.Equal("pd-kitchen", updated.DanteName);
        Assert.Equal(8, updated.Channels);
        Assert.Equal(new[] { "Ceiling L", "Ceiling R" }, updated.Speakers);
    }
}