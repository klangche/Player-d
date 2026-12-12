using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace PlayerD.Zone.Tests;

public class GroupApiTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    private record Group(string Slug, string Name, int Master, bool Muted, string Active, Dictionary<string, int> Sends);
    private record Link(string ZoneSlug, string GroupSlug);
    private record State(List<Group> Groups, List<Link> Links);

    [Fact]
    public async Task Linked_zones_can_be_saved_and_read_back()
    {
        var client = factory.CreateClient();
        var slug = $"party-{Guid.NewGuid():N}"[..14];

        var save = await client.PutAsJsonAsync("/api/groups", new
        {
            groups = new[]
            {
                new { slug, name = "Garden party", master = 60, muted = false, active = "all", sends = new Dictionary<string, int> { ["showroom"] = 55 } },
            },
            links = new[] { new { zoneSlug = "showroom", groupSlug = slug } },
        });
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var saved = await save.Content.ReadFromJsonAsync<State>();
        Assert.Contains(saved!.Groups, group => group.Slug == slug && group.Name == "Garden party");

        // A fresh read returns the saved state.
        var read = await client.GetFromJsonAsync<State>("/api/groups");
        var group = Assert.Single(read!.Groups, item => item.Slug == slug);
        Assert.Equal(55, group.Sends["showroom"]);
        Assert.Contains(read.Links, link => link.ZoneSlug == "showroom" && link.GroupSlug == slug);
    }

    [Fact]
    public async Task A_group_without_a_name_is_rejected()
    {
        var client = factory.CreateClient();

        var save = await client.PutAsJsonAsync("/api/groups", new
        {
            groups = new[] { new { slug = "unnamed", name = "", master = 60, muted = false, active = "all", sends = new Dictionary<string, int>() } },
            links = Array.Empty<object>(),
        });

        Assert.Equal(HttpStatusCode.BadRequest, save.StatusCode);
    }
}
