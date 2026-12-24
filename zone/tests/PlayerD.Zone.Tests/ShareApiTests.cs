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
    private record ZoneLevel(int Master, bool Muted);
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
        var response = await factory.CreateClient().PutAsJsonAsync("/api/share/z/bar", Share());

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Only_an_admin_can_open_a_link()
    {
        await Admin("bar");
        var userPlus = factory.CreateUserClient("share-userplus", "userplus");

        var response = await userPlus.PutAsJsonAsync("/api/share/z/bar", Share());

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task A_link_is_closed_until_the_admin_opens_it()
    {
        var admin = await Admin("bar");
        await admin.PutAsJsonAsync("/api/share/z/bar", Share(open: false, volume: true));
        var guest = factory.CreateClient();

        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync("/api/public/z/bar")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await guest.PostAsJsonAsync("/api/public/z/bar", new { master = -30 })).StatusCode);
    }

    [Fact]
    public async Task A_guest_gets_and_changes_only_what_is_open()
    {
        var admin = await Admin("bar");
        (await admin.PutAsJsonAsync("/api/share/z/bar", Share(volume: true))).EnsureSuccessStatusCode();
        var guest = factory.CreateClient();

        var changed = await guest.PostAsJsonAsync("/api/public/z/bar", new { master = -30 });
        var view = await changed.Content.ReadFromJsonAsync<Guest>();

        Assert.Equal(-30, view!.Volume!.Master);
        Assert.Null(view.Sources);
        Assert.Null(view.Speakers);
        Assert.Equal(-30, (await admin.GetFromJsonAsync<Levels>("/api/levels"))!.Zones["bar"].Master);
        var source = await guest.PostAsJsonAsync("/api/public/z/bar",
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
        (await admin.PutAsJsonAsync("/api/share/g/all-zones", Share(volume: true))).EnsureSuccessStatusCode();
        var guest = factory.CreateClient();

        (await guest.PostAsJsonAsync("/api/public/g/all-zones", new { master = -60 })).EnsureSuccessStatusCode();
        (await guest.PostAsJsonAsync("/api/public/g/all-zones", new { master = -10 })).EnsureSuccessStatusCode();

        var levels = await admin.GetFromJsonAsync<Levels>("/api/levels");
        Assert.Equal(-10, levels!.Zones["bar"].Master);
        Assert.Equal(-20, levels.Zones["shop"].Master);
    }

    [Fact]
    public async Task A_removed_zone_loses_its_open_link()
    {
        var admin = await Admin("bar", "shop");
        (await admin.PutAsJsonAsync("/api/share/z/shop", Share())).EnsureSuccessStatusCode();

        await Admin("bar");
        await Admin("bar", "shop");

        Assert.Equal(HttpStatusCode.NotFound, (await factory.CreateClient().GetAsync("/api/public/z/shop")).StatusCode);
    }

    [Fact]
    public async Task A_linked_zone_volume_keeps_a_muted_zone_muted()
    {
        var admin = await Admin("bar", "shop");
        (await admin.PutAsJsonAsync("/api/levels", new
        {
            zones = new Dictionary<string, object> { ["bar"] = new { master = -10, muted = true, active = "dante" } },
        })).EnsureSuccessStatusCode();
        (await admin.PutAsJsonAsync("/api/share/g/all-zones", Share(volume: true))).EnsureSuccessStatusCode();

        (await factory.CreateClient().PostAsJsonAsync("/api/public/g/all-zones", new { master = -30 })).EnsureSuccessStatusCode();

        Assert.True((await admin.GetFromJsonAsync<Levels>("/api/levels"))!.Zones["bar"].Muted);
    }

    [Fact]
    public async Task A_hidden_fallback_speaker_cannot_be_changed()
    {
        var admin = await Admin("zone");
        (await admin.PutAsJsonAsync("/api/share/z/zone", Share(speakers: true))).EnsureSuccessStatusCode();

        var response = await factory.CreateClient().PostAsJsonAsync("/api/public/z/zone",
            new { speaker = new { id = "yaml-0", level = -60, muted = true } });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task A_zone_and_a_linked_zone_with_one_slug_are_opened_apart()
    {
        var admin = await Admin("party");
        (await admin.PutAsJsonAsync("/api/groups", new { groups = new[] { new { slug = "party", name = "Party" } } }))
            .EnsureSuccessStatusCode();
        (await admin.PutAsJsonAsync("/api/share/g/party", Share(volume: true))).EnsureSuccessStatusCode();
        var guest = factory.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await guest.GetAsync("/api/public/g/party")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync("/api/public/z/party")).StatusCode);
    }
}
