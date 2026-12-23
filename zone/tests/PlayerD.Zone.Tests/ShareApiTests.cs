using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace PlayerD.Zone.Tests;

public class ShareApiTests(ZoneAppFactory factory)
    : IClassFixture<ZoneAppFactory>
{
    private record Volume(int Master, bool Muted);
    private record Level(string Id, bool Muted);
    private record Guest(string Name, bool Linked, Volume? Volume, List<Level>? Sources, List<Level>? Speakers);
    private record ZoneLevel(int Master);
    private record Levels(Dictionary<string, ZoneLevel> Zones);

    private static object Share(bool open = true, bool volume = false, bool sources = false, bool speakers = false) =>
        new { open, volume, sources, speakers };

    private static object Place(string slug) =>
        new { slug, building = "B", floor = "1", room = slug, zone = slug, direction = "east" };

    private async Task<HttpClient> Admin(params string[] zones)
    {
        var admin = factory.CreateSignedInClient();
        var saved = await admin.PutAsJsonAsync("/api/places", new { zones = zones.Select(Place), plans = Array.Empty<object>() });
        saved.EnsureSuccessStatusCode();
        return admin;
    }

    [Fact]
    public async Task Share_settings_need_a_session()
    {
        var response = await factory.CreateClient().PutAsJsonAsync("/api/share/bar", Share());

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task A_link_is_closed_until_the_admin_opens_it()
    {
        var admin = await Admin("bar");
        await admin.PutAsJsonAsync("/api/share/bar", Share(open: false, volume: true));
        var guest = factory.CreateClient();

        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync("/api/public/zones/bar")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await guest.PostAsJsonAsync("/api/public/zones/bar", new { master = -30 })).StatusCode);
    }

    [Fact]
    public async Task A_guest_gets_and_changes_only_what_is_open()
    {
        var admin = await Admin("bar");
        (await admin.PutAsJsonAsync("/api/share/bar", Share(volume: true))).EnsureSuccessStatusCode();
        var guest = factory.CreateClient();

        var changed = await guest.PostAsJsonAsync("/api/public/zones/bar", new { master = -30 });
        var view = await changed.Content.ReadFromJsonAsync<Guest>();

        Assert.Equal(-30, view!.Volume!.Master);
        Assert.Null(view.Sources);
        Assert.Null(view.Speakers);
        Assert.Equal(-30, (await admin.GetFromJsonAsync<Levels>("/api/levels"))!.Zones["bar"].Master);
        var source = await guest.PostAsJsonAsync("/api/public/zones/bar",
            new { source = new { id = "spotify", level = -10, muted = false } });
        Assert.Equal(HttpStatusCode.Forbidden, source.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/levels")).StatusCode);
    }

    [Fact]
    public async Task A_linked_zone_moves_its_zones_together_and_keeps_the_balance()
    {
        var admin = await Admin("bar", "shop");
        (await admin.PutAsJsonAsync("/api/levels", new
        {
            zones = new Dictionary<string, object>
            {
                ["bar"] = new { master = -10, muted = false, active = "dante" },
                ["shop"] = new { master = -20, muted = false, active = "dante" },
            },
        })).EnsureSuccessStatusCode();
        (await admin.PutAsJsonAsync("/api/share/all-zones", Share(volume: true))).EnsureSuccessStatusCode();
        var guest = factory.CreateClient();

        (await guest.PostAsJsonAsync("/api/public/zones/all-zones", new { master = -60 })).EnsureSuccessStatusCode();
        (await guest.PostAsJsonAsync("/api/public/zones/all-zones", new { master = -10 })).EnsureSuccessStatusCode();

        var levels = await admin.GetFromJsonAsync<Levels>("/api/levels");
        Assert.Equal(-10, levels!.Zones["bar"].Master);
        Assert.Equal(-20, levels.Zones["shop"].Master);
    }

    [Fact]
    public async Task A_removed_zone_loses_its_open_link()
    {
        var admin = await Admin("bar", "shop");
        (await admin.PutAsJsonAsync("/api/share/shop", Share())).EnsureSuccessStatusCode();

        await Admin("bar");
        await Admin("bar", "shop");

        Assert.Equal(HttpStatusCode.NotFound, (await factory.CreateClient().GetAsync("/api/public/zones/shop")).StatusCode);
    }
}
