using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace PlayerD.Zone.Tests;

public class PanicApiTests
{
    private record Panic(bool Active);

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
    public async Task Sound_stays_stopped_for_a_caller_without_a_session()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateClient();
        await client.PostAsync("/api/panic", null);

        var response = await client.DeleteAsync("/api/panic");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.True((await client.GetFromJsonAsync<Panic>("/api/panic"))!.Active);
    }

    [Fact]
    public async Task An_account_that_is_not_set_up_cannot_turn_the_sound_on()
    {
        using var app = new ZoneAppFactory();
        await app.CreateSignedInClient().PostAsJsonAsync("/api/users", new { username = "anna", password = "temporary-pass-1" });
        var client = app.CreateClient();
        ZoneAppFactory.Keep(client, await client.PostAsJsonAsync("/api/auth/login", new { username = "anna", password = "temporary-pass-1" }));
        await client.PostAsync("/api/panic", null);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.DeleteAsync("/api/panic")).StatusCode);
    }

    [Fact]
    public async Task A_signed_in_user_turns_the_sound_back_on()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateSignedInClient();
        await client.PostAsync("/api/panic", null);

        var response = await client.DeleteAsync("/api/panic");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False((await client.GetFromJsonAsync<Panic>("/api/panic"))!.Active);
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
