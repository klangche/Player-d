using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace PlayerD.Zone.Tests;

public class NetworkApiTests(ZoneAppFactory factory)
    : IClassFixture<ZoneAppFactory>
{
    private record Interface(string Name, string Address, string Status);
    private record Network(string DanteNic, Interface[] Interfaces);

    [Fact]
    public async Task Dante_nic_can_be_read_and_changed()
    {
        var client = factory.CreateSignedInClient();

        var getResponse = await client.GetAsync("/api/network");
        Assert.Equal(HttpStatusCode.OK, getResponse.StatusCode);
        var current = await getResponse.Content.ReadFromJsonAsync<Network>();
        Assert.NotNull(current);
        Assert.False(string.IsNullOrWhiteSpace(current!.DanteNic));
        Assert.NotNull(current.Interfaces);

        // Pick an interface that exists on this host, when there is one.
        var pick = current.Interfaces.FirstOrDefault(item => item.Name != current.DanteNic);
        if (pick is null)
        {
            return;
        }

        var putResponse = await client.PutAsJsonAsync("/api/network", new { danteNic = pick.Name });
        Assert.Equal(HttpStatusCode.OK, putResponse.StatusCode);
        var updated = await putResponse.Content.ReadFromJsonAsync<Network>();
        Assert.Equal(pick.Name, updated!.DanteNic);

        var saved = await client.GetFromJsonAsync<Network>("/api/network");
        Assert.Equal(pick.Name, saved!.DanteNic);
    }

    [Fact]
    public async Task Unknown_dante_nic_is_rejected()
    {
        var client = factory.CreateSignedInClient();

        var response = await client.PutAsJsonAsync("/api/network", new { danteNic = "no-such-nic" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        Assert.Contains("not found", body!["error"]);
    }
}
