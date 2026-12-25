using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace PlayerD.Zone.Tests;

public class PanicApiTests
{
    private record Panic(bool Active, bool Button);

    [Fact]
    public async Task Anyone_can_stop_the_sound_without_signing_in()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateClient();
        Assert.False((await client.GetFromJsonAsync<Panic>("/api/panic"))!.Active);

        var response = await client.PostAsync("/api/panic", null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True((await client.GetFromJsonAsync<Panic>("/api/panic"))!.Active);
    }

    [Fact]
    public async Task Anyone_can_turn_the_sound_back_on()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateClient();
        await client.PostAsync("/api/panic", null);

        var response = await client.DeleteAsync("/api/panic");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False((await client.GetFromJsonAsync<Panic>("/api/panic"))!.Active);
    }

    [Fact]
    public async Task An_admin_takes_the_button_off_one_page_and_puts_it_back()
    {
        using var app = new ZoneAppFactory();
        var admin = app.CreateSignedInClient();
        var guest = app.CreateClient();

        (await admin.PutAsJsonAsync("/api/panic/pages", new { page = "login", button = false })).EnsureSuccessStatusCode();

        Assert.False((await guest.GetFromJsonAsync<Panic>("/api/panic?page=login"))!.Button);
        Assert.True((await guest.GetFromJsonAsync<Panic>("/api/panic?page=zones"))!.Button);
        (await admin.PutAsJsonAsync("/api/panic/pages", new { page = "login", button = true })).EnsureSuccessStatusCode();
        Assert.True((await guest.GetFromJsonAsync<Panic>("/api/panic?page=login"))!.Button);
    }

    [Fact]
    public async Task Only_an_admin_can_take_the_button_away()
    {
        using var app = new ZoneAppFactory();
        var user = app.CreateUserClient("panic-userplus", "userplus");

        var change = new { page = "login", button = false };

        Assert.Equal(HttpStatusCode.Unauthorized, (await app.CreateClient().PutAsJsonAsync("/api/panic/pages", change)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await user.PutAsJsonAsync("/api/panic/pages", change)).StatusCode);
    }

    [Fact]
    public async Task An_unknown_page_is_refused()
    {
        using var app = new ZoneAppFactory();

        var response = await app.CreateSignedInClient()
            .PutAsJsonAsync("/api/panic/pages", new { page = "z/nowhere", button = false });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public void A_removed_zone_forgets_its_setting_and_a_fixed_page_keeps_it()
    {
        var path = Path.Combine(Path.GetTempPath(), $"pd-panic-pages-{Guid.NewGuid():N}");
        var pages = new PanicPages(path);
        pages.Set("z/bar", false);
        pages.Set("login", false);

        pages.Keep(Array.Empty<string>());

        Assert.Equal(new[] { "login" }, new PanicPages(path).Hidden);
    }

    [Fact]
    public async Task Volumes_set_during_panic_apply_and_own_mutes_stay_after_resume()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateSignedInClient();
        await client.PostAsync("/api/panic", null);
        var zones = new
        {
            zones = new Dictionary<string, object>
            {
                ["kitchen"] = new { master = -30, muted = true, active = "spotify" },
            },
        };

        (await client.PutAsJsonAsync("/api/levels", zones)).EnsureSuccessStatusCode();
        await client.DeleteAsync("/api/panic");

        var saved = await client.GetFromJsonAsync<LevelsState>("/api/levels");
        Assert.Equal(-30, saved!.Zones!["kitchen"].Master);
        Assert.True(saved.Zones["kitchen"].Muted);
    }

    [Fact]
    public void The_switch_survives_a_restart()
    {
        var path = Path.Combine(Path.GetTempPath(), $"pd-panic-{Guid.NewGuid():N}");
        new PanicStore(path).Set(true);

        Assert.True(new PanicStore(path).Active);

        new PanicStore(path).Set(false);
        Assert.False(new PanicStore(path).Active);
    }
}
