using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace PlayerD.Zone.Tests;

public class AuthApiTests
{
    private record Status(bool Required, bool SignedIn, bool MustChange);
    private record Login(bool MustChange);

    [Fact]
    public async Task A_zone_request_without_a_session_is_rejected()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateClient();

        var response = await client.GetAsync("/api/zone");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Health_stays_open()
    {
        using var app = new ZoneAppFactory();

        Assert.Equal(HttpStatusCode.OK, (await app.CreateClient().GetAsync("/api/health")).StatusCode);
    }

    [Fact]
    public async Task Status_says_signed_out_before_the_sign_in()
    {
        using var app = new ZoneAppFactory();

        var status = await app.CreateClient().GetFromJsonAsync<Status>("/api/auth/status");

        Assert.True(status!.Required);
        Assert.False(status.SignedIn);
        Assert.False(status.MustChange);
    }

    [Fact]
    public async Task A_wrong_password_is_rejected()
    {
        using var app = new ZoneAppFactory();

        var response = await app.CreateClient().PostAsJsonAsync("/api/auth/login", new { password = "not-it" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task The_first_sign_in_works_and_asks_for_a_new_password()
    {
        using var app = new ZoneAppFactory();

        var response = await app.CreateClient().PostAsJsonAsync("/api/auth/login", new { password = ZoneAppFactory.Password });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var login = await response.Content.ReadFromJsonAsync<Login>();
        Assert.True(login!.MustChange);
        Assert.NotEmpty(response.Headers.GetValues("Set-Cookie"));
    }

    [Fact]
    public async Task The_password_can_be_changed_once_and_only_once()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateClient();
        var first = await client.PostAsJsonAsync("/api/auth/login", new { password = ZoneAppFactory.Password });
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        client.DefaultRequestHeaders.Add("Cookie", first.Headers.GetValues("Set-Cookie").First().Split(';')[0]);

        // Too short: rejected, the password still works.
        var shortChange = await client.PostAsJsonAsync("/api/auth/change", new { currentPassword = ZoneAppFactory.Password, newPassword = "short" });
        Assert.Equal(HttpStatusCode.BadRequest, shortChange.StatusCode);

        var change = await client.PostAsJsonAsync("/api/auth/change", new { currentPassword = ZoneAppFactory.Password, newPassword = "showroom-2026" });
        Assert.Equal(HttpStatusCode.OK, change.StatusCode);

        // The session stays, the change flag is off.
        var status = await client.GetFromJsonAsync<Status>("/api/auth/status");
        Assert.True(status!.SignedIn);
        Assert.False(status.MustChange);

        // The old password is gone.
        var old = await app.CreateClient().PostAsJsonAsync("/api/auth/login", new { password = ZoneAppFactory.Password });
        Assert.Equal(HttpStatusCode.Unauthorized, old.StatusCode);

        var fresh = await app.CreateClient().PostAsJsonAsync("/api/auth/login", new { password = "showroom-2026" });
        Assert.Equal(HttpStatusCode.OK, fresh.StatusCode);
    }

    [Fact]
    public async Task Sign_out_all_sessions_ends_the_session()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateSignedInClient();

        var signOut = await client.PostAsync("/api/auth/logout-all", null);
        Assert.Equal(HttpStatusCode.OK, signOut.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/zone")).StatusCode);
    }

    [Fact]
    public async Task Sign_out_all_needs_a_session()
    {
        using var app = new ZoneAppFactory();

        var response = await app.CreateClient().PostAsync("/api/auth/logout-all", null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task The_first_password_opens_nothing_until_it_is_changed()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new { password = ZoneAppFactory.Password });
        client.DefaultRequestHeaders.Add("Cookie", login.Headers.GetValues("Set-Cookie").First().Split(';')[0]);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/zone")).StatusCode);
    }

    [Theory]
    [InlineData("127.0.0.1", 400)]
    [InlineData("192.168.1.20", 401)]
    public async Task The_spotify_event_needs_no_session_from_this_machine_only(string address, int expected)
    {
        using var app = new ZoneAppFactory();
        _ = app.CreateClient();

        var context = await app.Server.SendAsync(request =>
        {
            request.Request.Method = "POST";
            request.Request.Path = "/api/spotify/event";
            request.Request.ContentType = "application/json";
            request.Request.Body = new MemoryStream("{\"zone\":\"nowhere\"}"u8.ToArray());
            request.Request.ContentLength = request.Request.Body.Length;
            request.Connection.RemoteIpAddress = System.Net.IPAddress.Parse(address);
        });

        // 400: the call got through and the zone is unknown.
        Assert.Equal(expected, context.Response.StatusCode);
    }
}
