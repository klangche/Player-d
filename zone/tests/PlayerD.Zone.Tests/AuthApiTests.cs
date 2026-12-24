using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace PlayerD.Zone.Tests;

public class AuthApiTests
{
    private const string Code = ZoneAppFactory.SetupCode;
    private const string Password = ZoneAppFactory.Password;
    private static readonly object[] Questions = ZoneAppFactory.Questions;

    private static async Task<JsonElement> Body(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<JsonElement>();

    private static Task<HttpResponseMessage> Login(HttpClient client, string username, string password) =>
        client.PostAsJsonAsync("/api/auth/login", new { username, password });

    private static object Setup(string code = Code, string username = "boss", string password = Password, object[]? questions = null) =>
        new { code, username, password, questions = questions ?? Questions };

    [Fact]
    public async Task A_zone_request_without_a_session_is_rejected()
    {
        using var app = new ZoneAppFactory();

        Assert.Equal(HttpStatusCode.Unauthorized, (await app.CreateClient().GetAsync("/api/zone")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.CreateClient().GetAsync("/api/users")).StatusCode);
    }

    [Fact]
    public async Task Health_stays_open()
    {
        using var app = new ZoneAppFactory();

        Assert.Equal(HttpStatusCode.OK, (await app.CreateClient().GetAsync("/api/health")).StatusCode);
    }

    [Fact]
    public async Task The_setup_is_open_until_the_first_super_admin_exists()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateClient();
        var before = await client.GetFromJsonAsync<JsonElement>("/api/auth/status");
        Assert.True(before.GetProperty("setupNeeded").GetBoolean());

        var setup = await client.PostAsJsonAsync("/api/auth/setup", Setup());
        ZoneAppFactory.Keep(client, setup);
        Assert.Equal(29, (await Body(setup)).GetProperty("recoveryKey").GetString()!.Length);

        var after = await client.GetFromJsonAsync<JsonElement>("/api/auth/status");
        Assert.False(after.GetProperty("setupNeeded").GetBoolean());
        Assert.Equal("superadmin", after.GetProperty("role").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await app.CreateClient().PostAsJsonAsync("/api/auth/setup", Setup(username: "other"))).StatusCode);
    }

    [Theory]
    [InlineData("wrong-code", "boss", Password, 401)]
    [InlineData(Code, "a", Password, 400)]
    [InlineData(Code, "boss", "short", 400)]
    public async Task The_setup_checks_the_code_name_and_password(string code, string username, string password, int status)
    {
        using var app = new ZoneAppFactory();

        var response = await app.CreateClient().PostAsJsonAsync("/api/auth/setup", Setup(code, username, password));

        Assert.Equal(status, (int)response.StatusCode);
    }

    [Fact]
    public async Task The_setup_needs_three_answered_questions()
    {
        using var app = new ZoneAppFactory();

        var response = await app.CreateClient().PostAsJsonAsync("/api/auth/setup", Setup(questions: Questions[..2]));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task A_wrong_password_is_rejected_and_five_of_them_lock_the_name()
    {
        using var app = new ZoneAppFactory();
        app.CreateSignedInClient();
        var client = app.CreateClient();

        for (var i = 0; i < 5; i++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await Login(client, "boss", "not-it")).StatusCode);
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, (await Login(client, "boss", Password)).StatusCode);
    }

    [Fact]
    public async Task The_three_answers_set_a_new_password()
    {
        using var app = new ZoneAppFactory();
        var signedIn = app.CreateSignedInClient();
        var client = app.CreateClient();

        var questions = await client.PostAsJsonAsync("/api/auth/forgot/questions", new { username = "Boss" });
        Assert.Equal(3, (await Body(questions)).GetProperty("questions").GetArrayLength());
        var wrong = await client.PostAsJsonAsync("/api/auth/forgot/answers",
            new { username = "boss", answers = new[] { "rex", "lund", "saab" }, newPassword = "brand-new-pass" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        // Case and extra spaces do not matter.
        var right = await client.PostAsJsonAsync("/api/auth/forgot/answers",
            new { username = "boss", answers = new[] { " REX ", "lund", "old  volvo" }, newPassword = "brand-new-pass" });
        Assert.Equal(HttpStatusCode.OK, right.StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Login(client, "boss", "brand-new-pass")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await signedIn.GetAsync("/api/zone")).StatusCode);
    }

    [Fact]
    public async Task The_recovery_key_gives_the_username_back_and_works_once()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateClient();
        var key = (await Body(await client.PostAsJsonAsync("/api/auth/setup", Setup()))).GetProperty("recoveryKey").GetString()!;

        var used = await client.PostAsJsonAsync("/api/auth/forgot/key",
            new { recoveryKey = key.Replace("-", " ").ToUpperInvariant(), newPassword = "brand-new-pass" });

        var body = await Body(used);
        Assert.Equal("boss", body.GetProperty("username").GetString());
        Assert.NotEqual(key, body.GetProperty("recoveryKey").GetString());
        var again = await client.PostAsJsonAsync("/api/auth/forgot/key", new { recoveryKey = key, newPassword = "another-pass-1" });
        Assert.Equal(HttpStatusCode.Unauthorized, again.StatusCode);
    }

    [Fact]
    public async Task A_new_user_must_set_a_password_and_recovery_first()
    {
        using var app = new ZoneAppFactory();
        var admin = app.CreateSignedInClient();
        await admin.PostAsJsonAsync("/api/users", new { username = "anna", password = "temporary-pass-1", role = "user" });
        var client = app.CreateClient();
        ZoneAppFactory.Keep(client, await Login(client, "anna", "temporary-pass-1"));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/zone")).StatusCode);

        var same = await client.PostAsJsonAsync("/api/auth/complete", new { newPassword = "temporary-pass-1", questions = Questions });
        Assert.Equal(HttpStatusCode.BadRequest, same.StatusCode);
        var done = await client.PostAsJsonAsync("/api/auth/complete", new { newPassword = Password, questions = Questions });
        Assert.Equal(HttpStatusCode.OK, done.StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/zone")).StatusCode);
    }

    [Theory]
    [InlineData("user", "/api/levels", true)]
    [InlineData("user", "/api/mixer", false)]
    [InlineData("user", "/api/groups", false)]
    [InlineData("userplus", "/api/mixer", true)]
    [InlineData("userplus", "/api/places", false)]
    [InlineData("userplus", "/api/network", false)]
    [InlineData("admin", "/api/places", true)]
    public async Task A_role_limits_what_can_be_changed(string role, string path, bool allowed)
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateUserClient("anna", role);

        var response = await client.PutAsJsonAsync(path, new { });

        Assert.Equal(allowed, response.StatusCode != HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Only_admins_see_users_and_an_admin_cannot_touch_admins()
    {
        using var app = new ZoneAppFactory();
        var userPlus = app.CreateUserClient("anna", "userplus");
        var admin = app.CreateUserClient("adam", "admin");

        Assert.Equal(HttpStatusCode.Forbidden, (await userPlus.GetAsync("/api/users")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/users")).StatusCode);
        var another = await admin.PostAsJsonAsync("/api/users", new { username = "eve", password = "temporary-pass-1", role = "admin" });
        Assert.Equal(HttpStatusCode.Forbidden, another.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.DeleteAsync("/api/users/boss")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PutAsJsonAsync("/api/users/anna", new { role = "superadmin" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PutAsJsonAsync("/api/usergroups/Bosses", new { role = "admin" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.DeleteAsync("/api/users/anna")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await userPlus.GetAsync("/api/zone")).StatusCode);
    }

    [Fact]
    public async Task The_last_super_admin_stays()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateSignedInClient();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/users/boss", new { role = "admin" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.DeleteAsync("/api/users/boss")).StatusCode);
    }

    [Fact]
    public async Task A_group_gives_its_members_a_role()
    {
        using var app = new ZoneAppFactory();
        var admin = app.CreateSignedInClient();
        var anna = app.CreateUserClient("anna", "user");
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync("/api/usergroups/Staff", new { role = "userplus" })).StatusCode);

        await admin.PutAsJsonAsync("/api/users/anna", new { groups = new[] { "Staff" } });
        Assert.NotEqual(HttpStatusCode.Forbidden, (await anna.PutAsJsonAsync("/api/mixer", new { })).StatusCode);

        await admin.DeleteAsync("/api/usergroups/Staff");
        Assert.Equal(HttpStatusCode.Forbidden, (await anna.PutAsJsonAsync("/api/mixer", new { })).StatusCode);
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(true, true)]
    public async Task The_old_admin_password_becomes_the_admin_account(bool neverChanged, bool setupNeeded)
    {
        var legacy = Path.Combine(Path.GetTempPath(), $"pd-legacy-{Guid.NewGuid():N}.json");
        var salt = new byte[16];
        var hash = System.Security.Cryptography.Rfc2898DeriveBytes.Pbkdf2(
            "old-password-1", salt, 100_000, System.Security.Cryptography.HashAlgorithmName.SHA256, 32);
        await File.WriteAllTextAsync(legacy, JsonSerializer.Serialize(
            new { Salt = Convert.ToBase64String(salt), Hash = Convert.ToBase64String(hash), MustChange = neverChanged }));

        var store = new AuthStore(legacy, null, reset: false);

        Assert.Equal(setupNeeded, store.SetupNeeded);
        Assert.Equal(setupNeeded, store.Login("admin", "old-password-1", "").Token is null);
    }

    [Fact]
    public void A_damaged_accounts_file_stops_the_start()
    {
        var legacy = Path.Combine(Path.GetTempPath(), $"pd-bad-{Guid.NewGuid():N}.json");
        File.WriteAllText(Path.ChangeExtension(legacy, ".accounts.json"), "{\"Users\":[");

        Assert.Throws<InvalidOperationException>(() => new AuthStore(legacy, null, reset: false));
    }

    [Fact]
    public async Task Recovery_lifts_the_sign_in_lock()
    {
        using var app = new ZoneAppFactory();
        app.CreateSignedInClient();
        var client = app.CreateClient();
        for (var i = 0; i < 5; i++) await Login(client, "boss", "not-it");

        await client.PostAsJsonAsync("/api/auth/forgot/answers",
            new { username = "boss", answers = new[] { "rex", "lund", "old volvo" }, newPassword = "brand-new-pass" });

        Assert.Equal(HttpStatusCode.OK, (await Login(client, "boss", "brand-new-pass")).StatusCode);
    }

    [Fact]
    public async Task A_temporary_password_cannot_be_kept_through_recovery()
    {
        using var app = new ZoneAppFactory();
        await app.CreateSignedInClient().PostAsJsonAsync("/api/users", new { username = "anna", password = "temporary-pass-1" });
        var client = app.CreateClient();
        ZoneAppFactory.Keep(client, await Login(client, "anna", "temporary-pass-1"));

        var response = await client.PostAsJsonAsync("/api/auth/recovery", new { password = "temporary-pass-1", questions = Questions });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Sign_out_all_sessions_ends_the_session()
    {
        using var app = new ZoneAppFactory();
        var client = app.CreateSignedInClient();

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/auth/logout-all", null)).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/zone")).StatusCode);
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
            request.Connection.RemoteIpAddress = IPAddress.Parse(address);
        });

        // 400: the call got through and the zone is unknown.
        Assert.Equal(expected, context.Response.StatusCode);
    }
}
