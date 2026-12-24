using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace PlayerD.Zone.Tests;

/// <summary>
/// The zone app for tests. It sets a known setup code and keeps the auth
/// files out of /config, so each test class starts clean.
/// </summary>
public class ZoneAppFactory : WebApplicationFactory<Program>
{
    public const string SetupCode = "test-setup-code";
    public const string Admin = "boss";
    public const string Password = "own-password-1";

    public static readonly object[] Questions =
    {
        new { question = "First pet?", answer = "Rex" },
        new { question = "Birth town?", answer = "Lund" },
        new { question = "First car?", answer = "Old Volvo" },
    };

    private readonly string _authFile =
        Path.Combine(Path.GetTempPath(), $"pd-auth-{Guid.NewGuid():N}.json");
    private readonly string _levelsFile =
        Path.Combine(Path.GetTempPath(), $"pd-levels-{Guid.NewGuid():N}.json");
    private readonly string _nicFile =
        Path.Combine(Path.GetTempPath(), $"pd-dante-nic-{Guid.NewGuid():N}");
    private readonly string _stateDir =
        Path.Combine(Path.GetTempPath(), $"pd-state-{Guid.NewGuid():N}");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("PLAYERD_ADMIN_PASSWORD", SetupCode);
        builder.UseSetting("PLAYERD_CONFIG_DIR", _stateDir);
        builder.UseSetting("PLAYERD_AUTH_FILE", _authFile);
        builder.UseSetting("PLAYERD_LEVELS_FILE", _levelsFile);
        builder.UseSetting("PLAYERD_DANTE_NIC_FILE", _nicFile);
    }

    /// <summary>A client with a super admin session; runs the setup first.</summary>
    public HttpClient CreateSignedInClient()
    {
        var client = CreateClient();
        var response = Post(client, "/api/auth/setup",
            new { code = SetupCode, username = Admin, password = Password, questions = Questions });
        if (!response.IsSuccessStatusCode)
        {
            response = Post(client, "/api/auth/login", new { username = Admin, password = Password });
        }
        return Keep(client, response);
    }

    /// <summary>A new account with this role, signed in and set up.</summary>
    public HttpClient CreateUserClient(string name, string role)
    {
        CreateSignedInClient().PostAsJsonAsync("/api/users", new { username = name, password = "temporary-pass-1", role })
            .GetAwaiter().GetResult().EnsureSuccessStatusCode();
        var client = CreateClient();
        Keep(client, Post(client, "/api/auth/login", new { username = name, password = "temporary-pass-1" }));
        Post(client, "/api/auth/complete", new { newPassword = Password, questions = Questions }).EnsureSuccessStatusCode();
        return client;
    }

    /// <summary>Sends the session cookie of a sign-in response from now on.</summary>
    public static HttpClient Keep(HttpClient client, HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.Remove("Cookie");
        client.DefaultRequestHeaders.Add("Cookie", response.Headers.GetValues("Set-Cookie").First().Split(';')[0]);
        return client;
    }

    private static HttpResponseMessage Post(HttpClient client, string path, object body) =>
        client.PostAsJsonAsync(path, body).GetAwaiter().GetResult();
}
