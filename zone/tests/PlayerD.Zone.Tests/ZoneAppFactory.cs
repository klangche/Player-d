using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace PlayerD.Zone.Tests;

/// <summary>
/// The zone app for tests. It sets a known first-run password and keeps
/// the auth file out of /config, so each test class starts clean.
/// </summary>
public class ZoneAppFactory : WebApplicationFactory<Program>
{
    public const string Password = "test-password-1";
    public const string OwnPassword = "own-password-1";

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
        builder.UseSetting("PLAYERD_ADMIN_PASSWORD", Password);
        builder.UseSetting("PLAYERD_CONFIG_DIR", _stateDir);
        builder.UseSetting("PLAYERD_AUTH_FILE", _authFile);
        builder.UseSetting("PLAYERD_LEVELS_FILE", _levelsFile);
        builder.UseSetting("PLAYERD_DANTE_NIC_FILE", _nicFile);
    }

    /// <summary>A client with an admin session, as after a sign-in.</summary>
    public HttpClient CreateSignedInClient()
    {
        // A second client of the same app signs in with the changed password.
        var login = Login(Password);
        var first = login.IsSuccessStatusCode;
        if (!first) login = Login(OwnPassword);
        login.EnsureSuccessStatusCode();
        var cookie = login.Headers.GetValues("Set-Cookie").First().Split(';')[0];

        var client = CreateClient();
        client.DefaultRequestHeaders.Add("Cookie", cookie);
        // Every other call needs the first-run password changed.
        if (first)
        {
            client.PostAsJsonAsync("/api/auth/change", new { currentPassword = Password, newPassword = OwnPassword })
                .GetAwaiter().GetResult().EnsureSuccessStatusCode();
        }
        return client;
    }

    private HttpResponseMessage Login(string password) =>
        CreateClient().PostAsJsonAsync("/api/auth/login", new { password }).GetAwaiter().GetResult();
}
