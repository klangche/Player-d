using PlayerD.Zone;

// `player-d-zone doctor`: check this host and exit without starting the app.
if (args.Length > 0 && args[0] == "doctor")
{
    Environment.Exit(Doctor.Run(Environment.GetEnvironmentVariable("PLAYERD_DANTE_NIC"), Console.Out));
}

var builder = WebApplication.CreateBuilder(args);

// Build configuration from environment variables (step 2 seed).
var seed = ZoneSettings.From(
    builder.Configuration["PLAYERD_ZONE_NAME"],
    builder.Configuration["PLAYERD_DANTE_NAME"],
    builder.Configuration["PLAYERD_CHANNELS"],
    builder.Configuration["PLAYERD_SPEAKERS"],
    builder.Configuration["PLAYERD_HTTP_PORT"]);

// State folder: PLAYERD_CONFIG_DIR, else /var/lib/player-d, or /config when
// an older install still has it. A per-file setting overrides each path.
var stateDir = StateDirectory.Resolve(builder.Configuration["PLAYERD_CONFIG_DIR"]);
string StateFile(string setting, string name) =>
    builder.Configuration[setting] ?? Path.Combine(stateDir, name);

// Zone configuration file in the state folder. After the first start the
// app keeps its own state here; the env values are no longer used for
// Name/DanteName/Channels/Speakers.
var zoneFile = StateFile("PLAYERD_ZONE_FILE", "zone.json");
var zoneStore = new ZoneStore(zoneFile, seed);

// Dante manager config file.
var danteFile = StateFile("PLAYERD_DANTE_FILE", "dante.json");
var danteStore = new DanteStore(danteFile);

// Dante NIC chosen in Settings > Network. player-d-zone-start reads the
// same plain file before it starts Statime and the app.
var danteNicFile = StateFile("PLAYERD_DANTE_NIC_FILE", "dante-nic");
var networkStore = new DanteNetworkStore(danteNicFile, builder.Configuration["PLAYERD_DANTE_NIC"]);

// Linked zones config file.
var groupsFile = StateFile("PLAYERD_GROUPS_FILE", "groups.json");
var groupStore = new GroupStore(groupsFile);

// Site layout: every zone with its building, floor and room, room maps
// and floor plans. One app runs the whole site, so this has no fixed size.
var placesFile = StateFile("PLAYERD_PLACES_FILE", "places.json");
var placeStore = new PlaceStore(placesFile, zoneStore.Current.Name);
var mapsDir = StateFile("PLAYERD_MAPS_DIR", "maps");

// Mixer levels.
var mixerFile = StateFile("PLAYERD_MIXER_FILE", "mixer.json");
var mixerStore = new MixerStore(mixerFile);

// WebGUI zone levels and active source.
var levelsFile = StateFile("PLAYERD_LEVELS_FILE", "levels.json");
var levelsStore = new LevelsStore(levelsFile);

// What each zone link offers without a sign-in.
var shareStore = new ShareStore(StateFile("PLAYERD_SHARE_FILE", "share.json"));

// Admin password hash and web sessions.
// The first start makes a password and prints it to the log once.
var authFile = StateFile("PLAYERD_AUTH_FILE", "auth.json");
var auth = new AuthStore(
    authFile,
    builder.Configuration["PLAYERD_ADMIN_PASSWORD"],
    string.Equals(builder.Configuration["PLAYERD_RESET_PASSWORD"], "true", StringComparison.OrdinalIgnoreCase));

// Spotify Connect receiver state (now playing from librespot).
var spotifyZones = new SpotifyZones();

// PANIC: one switch that silences every speaker output.
var panic = new PanicStore(StateFile("PLAYERD_PANIC_FILE", "panic"));

// Dante stream sizes. Inputs are the sources into the zone; the speaker
// outputs come from the zone channel count.
var inputs = int.TryParse(builder.Configuration["PLAYERD_INPUTS"], out var parsedInputs)
    && parsedInputs is >= 1 and <= 256
    ? parsedInputs
    : 2;
var sampleRate = int.TryParse(builder.Configuration["PLAYERD_SAMPLE_RATE"], out var parsedRate)
    && parsedRate is 44100 or 48000 or 96000
    ? parsedRate
    : 48000;

builder.WebHost.UseUrls($"http://+:{(zoneStore.Current.Port)}");

var app = builder.Build();

// One Dante device for every zone: inputs (RX) and speaker outputs (TX)
// allocated to the zones in place order.
Func<SiteLayout> currentLayout = () =>
    SiteLayout.From(
        zoneStore.Current,
        placeStore.Current.Zones ?? new List<PlaceZone>(),
        danteStore.Current.Patch,
        inputs,
        sampleRate);

// Local receivers: a Spotify Connect device per zone, and AirPlay on request.
var pipeDir = builder.Configuration["PLAYERD_PIPE_DIR"] ?? "/tmp";
var receivers = new Receivers(
    pipeDir,
    sampleRate,
    builder.Configuration["PLAYERD_AIRPLAY"] == "1",
    app.Logger);

var mixer = new MixerEngine(mixerStore, levelsStore, currentLayout, app.Logger, receivers, panic);
mixer.Start();
app.Lifetime.ApplicationStopping.Register(() => { mixer.Stop(); receivers.Dispose(); });

var version = app.Configuration["PLAYERD_VERSION"] ?? "dev";

if (auth.NewPassword is not null)
{
    app.Logger.LogWarning(
        "Admin password for zone {Name}: {Password}  (sign in, then set your own password)",
        zoneStore.Current.Name,
        auth.NewPassword);
}

// Health check (always serves current version).
app.MapGet("/api/health", () => Results.Ok(new { status = "ok", version }));

// ---- Login and sessions ----
// The web page needs a session for every /api call except health and
// these auth calls. The cookie is HttpOnly, so a script cannot read it.
static CookieOptions SessionCookie() => new()
{
    HttpOnly = true,
    SameSite = SameSiteMode.Lax,
    Path = "/",
    MaxAge = AuthStore.SessionLife,
};

app.MapGet("/api/auth/status", (HttpContext context) =>
{
    var signedIn = auth.IsValidSession(context.Request.Cookies[AuthStore.CookieName]);
    return Results.Ok(new
    {
        required = true,
        signedIn,
        mustChange = signedIn && auth.MustChange,
    });
});

app.MapPost("/api/auth/login", (LoginRequest request, HttpContext context) =>
{
    if (!auth.Verify(request.Password ?? ""))
    {
        return Results.Json(new { error = "Wrong password." }, statusCode: 401);
    }
    var token = auth.CreateSession();
    context.Response.Cookies.Append(AuthStore.CookieName, token, SessionCookie());
    return Results.Ok(new { mustChange = auth.MustChange });
});

app.MapPost("/api/auth/change", (PasswordChange request, HttpContext context) =>
{
    var token = context.Request.Cookies[AuthStore.CookieName];
    if (!auth.IsValidSession(token))
    {
        return Results.Json(new { error = "Sign in first." }, statusCode: 401);
    }
    var error = auth.ChangePassword(request.CurrentPassword ?? "", request.NewPassword ?? "", token);
    return error is null ? Results.Ok(new { changed = true }) : Results.BadRequest(new { error });
});

app.MapPost("/api/auth/logout", (HttpContext context) =>
{
    auth.Revoke(context.Request.Cookies[AuthStore.CookieName]);
    context.Response.Cookies.Delete(AuthStore.CookieName, new CookieOptions { Path = "/" });
    return Results.Ok(new { signedOut = true });
});

app.MapPost("/api/auth/logout-all", (HttpContext context) =>
{
    if (!auth.IsValidSession(context.Request.Cookies[AuthStore.CookieName]))
    {
        return Results.Json(new { error = "Sign in first." }, statusCode: 401);
    }
    auth.RevokeAll();
    context.Response.Cookies.Delete(AuthStore.CookieName, new CookieOptions { Path = "/" });
    return Results.Ok(new { signedOut = true, all = true });
});

// Every other /api call needs a session.
app.Use(async (context, next) =>
{
    var path = context.Request.Path;
    var open = !path.StartsWithSegments("/api")
        || path.StartsWithSegments("/api/auth")
        // Zone links without sign-in; ShareApi checks what is open.
        || path.StartsWithSegments("/api/public")
        || path.StartsWithSegments("/api/health")
        // PANIC works from every screen, also before sign-in. Turning
        // the sound back on checks the session in its own handler.
        || path.StartsWithSegments("/api/panic")
        // librespot's event script runs on this machine and has no session.
        || (path == "/api/spotify/event"
            && context.Connection.RemoteIpAddress is { } remote
            && System.Net.IPAddress.IsLoopback(remote));
    if (open)
    {
        await next();
        return;
    }

    if (!auth.IsValidSession(context.Request.Cookies[AuthStore.CookieName]))
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        await context.Response.WriteAsJsonAsync(new { error = "Sign in first." });
        return;
    }

    // The first-run password only opens the change-password call.
    if (auth.MustChange)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(new { error = "Change the password first." });
        return;
    }

    await next();
});

// ---- PANIC ----

app.MapGet("/api/panic", () => Results.Ok(new { active = panic.Active }));

// Open on purpose: anyone who can reach the page can stop the sound.
app.MapPost("/api/panic", (HttpContext context) =>
{
    try
    {
        panic.Set(true);
    }
    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
    {
        // The sound is stopped; only the restart memory is missing.
        app.Logger.LogError(ex, "PANIC could not be saved; it will not survive a restart");
    }
    app.Logger.LogWarning("PANIC pressed from {Address}: all sound stopped", context.Connection.RemoteIpAddress);
    return Results.Ok(new { active = true });
});

app.MapDelete("/api/panic", (HttpContext context) =>
{
    if (!auth.IsValidSession(context.Request.Cookies[AuthStore.CookieName]))
    {
        return Results.Json(new { error = "Sign in first." }, statusCode: 401);
    }
    panic.Set(false);
    return Results.Ok(new { active = false });
});

// GET /api/zone – returns the current zone settings (app state or YAML seed).
app.MapGet("/api/zone", () => Results.Ok(zoneStore.Current));

// PUT /api/zone – the web page can edit Name/DanteName/Channels/Speakers.
// The port stays in the YAML and is never changed via this endpoint.
app.MapPut("/api/zone", (ZoneEdit update) =>
{
    // When action is "edit" update the zone settings.
    if (update.Action == "edit")
    {
        if (string.IsNullOrWhiteSpace(update.Name)) return Results.BadRequest(new { error = "Name is required." });
        if (string.IsNullOrWhiteSpace(update.DanteName)) return Results.BadRequest(new { error = "Dante name is required." });
        if (update.Channels < 1 || update.Channels > 256) return Results.BadRequest(new { error = "Channels must be 1..256." });
        var speakers = (update.Speakers ?? new List<string>())
            .Select(s => s.Trim())
            .Where(s => s.Length > 0)
            .ToList();
        if (speakers.Count == 0) return Results.BadRequest(new { error = "At least one speaker is required." });
        var next = new ZoneSettings(update.Name, update.DanteName, update.Channels, speakers, zoneStore.Current.Port);
        zoneStore.Update(next);
        // The Dante name or channel count changed: reopen the audio device.
        mixer.Restart();
        return Results.Ok(next);
    }
    // Delete is only allowed in the edit form path: the user must type
    // the word "delete" and the exact zone name.
    if (update.Action == "delete")
    {
        if (!string.Equals(update.Confirm, "delete", StringComparison.Ordinal))
        {
            return Results.BadRequest(new { error = "Type delete to confirm the deletion." });
        }
        return zoneStore.Delete(update.Name ?? "") ? Results.Ok(new { deleted = true }) : Results.BadRequest(new { error = "Zone name does not match. The zone was not deleted." });
    }
    return Results.BadRequest(new { error = "Unknown action: " + update.Action });
});

// ---- Network endpoints ----

// GET /api/network – current Dante NIC and every host interface.
app.MapGet("/api/network", () => Results.Ok(new
{
    danteNic = networkStore.Current,
    interfaces = networkStore.Interfaces(),
}));

// PUT /api/network – save the Dante NIC. A service restart applies it.
app.MapPut("/api/network", (NetworkEdit update) =>
{
    var error = networkStore.Save(update.DanteNic);
    if (error != null) return Results.BadRequest(new { error });
    return Results.Ok(new
    {
        danteNic = networkStore.Current,
        interfaces = networkStore.Interfaces(),
    });
});

// ---- Dante manager endpoints ----

// GET /api/dante/devices – list Dante speakers/devices
app.MapGet("/api/dante/devices", () => Results.Ok(danteStore.Current.Devices));

// POST /api/dante/devices – add a Dante speaker/device (name + IP)
app.MapPost("/api/dante/devices", (DanteDevice device) =>
{
    var err = danteStore.AddDevice(device);
    if (err != null) return Results.BadRequest(new { error = err });
    mixer.Restart();
    return Results.Ok(danteStore.Current.Devices);
});

// DELETE /api/dante/devices/{id} – remove a Dante speaker
app.MapDelete("/api/dante/devices/{id}", (string id) =>
{
    var ok = danteStore.RemoveDevice(id);
    if (!ok) return Results.BadRequest(new { error = "Device not found." });
    mixer.Restart();
    return Results.Ok(new { removed = true });
});

// GET /api/dante/patch – current speaker → zone map
app.MapGet("/api/dante/patch", () => Results.Ok(danteStore.Current.Patch));

// POST /api/dante/patch – map a speaker channel to a zone
app.MapPost("/api/dante/patch", (DanteMap map) =>
{
    var err = danteStore.MapSpeaker(map);
    if (err != null) return Results.BadRequest(new { error = err });
    mixer.Restart();
    return Results.Ok(danteStore.Current.Patch);
});

// DELETE /api/dante/patch/{id} – unmapping a speaker
app.MapDelete("/api/dante/patch/{id}", (string id) =>
{
    var ok = danteStore.UnmapSpeaker(id);
    if (!ok) return Results.BadRequest(new { error = "Map entry not found." });
    mixer.Restart();
    return Results.Ok(new { unmapped = true });
});

// ---- Mixer endpoints ----

// GET /api/mixer – levels, speaker slots and the audio status.
app.MapGet("/api/mixer", () => Results.Ok(new
{
    state = mixerStore.Current,
    layout = currentLayout(),
    audio = new { running = mixer.Running, error = mixer.Error },
}));

// PUT /api/mixer – replace the levels; the audio path reads them next block.
app.MapPut("/api/mixer", (MixerState state) => Results.Ok(mixerStore.Replace(state)));

// ---- WebGUI zone levels ----

// The web page keys levels by the zone slug (lowercase words joined by -).
static string ZoneSlug(string name)
{
    var text = new string(name.ToLowerInvariant()
        .Select(c => char.IsLetterOrDigit(c) ? c : '-')
        .ToArray());
    while (text.Contains("--"))
    {
        text = text.Replace("--", "-");
    }
    return text.Trim('-');
}

// GET /api/levels – the saved levels and active source per zone.
app.MapGet("/api/levels", () => Results.Ok(levelsStore.Current));

// PUT /api/levels – replace the levels and feed the current zone's
// levels into the audio mixer, so the sliders reach the speakers.
LevelsState SaveLevels(LevelsState state)
{
    var saved = levelsStore.Replace(state);
    var name = zoneStore.Current.Name;
    var slug = ZoneSlug(name);
    var zone = saved.Zones?
        .Where(item => string.Equals(item.Key, slug, StringComparison.OrdinalIgnoreCase)
            || string.Equals(item.Key, name, StringComparison.OrdinalIgnoreCase))
        .Select(item => item.Value)
        .FirstOrDefault();
    if (zone is not null)
    {
        // The web page keys speakers as sp-<patch id>; the audio loop keys
        // them by the patch id from MixerLayout. Drop the prefix so the
        // speaker sliders reach the mixer.
        var speakers = new Dictionary<string, MixerLevel>();
        foreach (var (key, level) in zone.Speakers ?? new Dictionary<string, MixerLevel>())
        {
            var id = key.StartsWith("sp-", StringComparison.Ordinal) ? key[3..] : key;
            speakers[id] = level;
        }
        mixerStore.Replace(mixerStore.Current with
        {
            Master = zone.Master,
            Muted = zone.Muted,
            Sources = zone.Sources ?? new Dictionary<string, MixerLevel>(),
            Speakers = speakers,
        });
    }
    return saved;
}

app.MapPut("/api/levels", (LevelsState state) => Results.Ok(SaveLevels(state)));

// ---- Zone links without sign-in ----
app.MapShare(
    shareStore,
    currentLayout,
    levelsStore,
    mixerStore,
    groupStore,
    spotifyZones,
    () => receivers.AirPlay?.Running ?? false,
    state => SaveLevels(state));

// ---- Spotify Connect endpoints ----

// GET /api/spotify – receiver status and now playing: the primary zone at
// the top, every zone under "zones".
app.MapGet("/api/spotify", () =>
{
    var zones = currentLayout().Zones.Select(zone => new
    {
        slug = zone.Slug,
        name = zone.Name,
        primary = zone.Primary,
        running = receivers.Spotify(zone.Slug)?.Running ?? false,
        status = spotifyZones.For(zone.Slug).Status,
        nowPlaying = spotifyZones.For(zone.Slug).NowPlaying,
    }).ToList();
    var first = zones.FirstOrDefault(zone => zone.primary) ?? zones.FirstOrDefault();
    return Results.Ok(new
    {
        running = first?.running ?? false,
        status = first?.status ?? "stopped",
        nowPlaying = first?.nowPlaying,
        zones,
    });
});

// POST /api/spotify/event – called by librespot's --onevent script.
app.MapPost("/api/spotify/event", (Dictionary<string, string> fields) =>
{
    var slug = fields.GetValueOrDefault("zone", "");
    if (!currentLayout().Zones.Any(zone => zone.Slug == slug))
    {
        return Results.BadRequest(new { error = "Unknown zone." });
    }
    spotifyZones.For(slug).ApplyEvent(fields.GetValueOrDefault("event", ""), fields);
    return Results.Ok(new { ok = true });
});

// ---- AirPlay endpoints ----

// GET /api/airplay – receiver status.
app.MapGet("/api/airplay", () =>
{
    var running = receivers.AirPlay?.Running ?? false;
    return Results.Ok(new { running, status = running ? "running" : "stopped" });
});

// A removed zone or linked zone loses its open link.
void PruneShares() => shareStore.Keep(currentLayout().Zones.Select(zone => $"z/{zone.Slug}")
    .Concat((groupStore.Current.Groups ?? new List<ZoneGroup>()).Select(group => $"g/{group.Slug}")));

// ---- Linked zones (combined zones) endpoints ----

// GET /api/groups – linked zones and which zone belongs to which group
app.MapGet("/api/groups", () => Results.Ok(groupStore.Current));

// PUT /api/groups – replace the whole linked-zone state
app.MapPut("/api/groups", (ZoneGroupState state) =>
{
    var err = groupStore.Replace(state);
    if (err != null) return Results.BadRequest(new { error = err });
    PruneShares();
    return Results.Ok(groupStore.Current);
});

// ---- Places (buildings, floors, rooms, zone layout) endpoints ----

// GET /api/places – every zone place and every floor plan.
app.MapGet("/api/places", () => Results.Ok(placeStore.Current));

// PUT /api/places – replace the whole place state. Building, floor, room
// and zone name are required for every zone.
app.MapPut("/api/places", (PlaceState state) =>
{
    var err = placeStore.Replace(state);
    if (err != null) return Results.BadRequest(new { error = err });
    PruneShares();
    // Zones or their order changed: the speaker slots moved.
    mixer.Restart();
    return Results.Ok(placeStore.Current);
});

// POST /api/places/maps?key=room-<slug> or floor-<building>-<floor>
// Upload one room map or floor plan image (PNG, JPG or WebP, up to 5 MB).
app.MapPost("/api/places/maps", async (HttpContext context) =>
{
    var key = PlaceStore.SafeMapName(context.Request.Query["key"]);
    if (key.Length == 0) return Results.BadRequest(new { error = "A map key is required." });
    if (!context.Request.HasFormContentType) return Results.BadRequest(new { error = "Send the image as a form file." });
    var form = await context.Request.ReadFormAsync();
    var file = form.Files.FirstOrDefault();
    if (file is null || file.Length == 0) return Results.BadRequest(new { error = "Pick an image file." });
    if (file.Length > 5 * 1024 * 1024) return Results.BadRequest(new { error = "The image is larger than 5 MB." });
    var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
    if (extension is not (".png" or ".jpg" or ".jpeg" or ".webp"))
    {
        return Results.BadRequest(new { error = "Use a PNG, JPG or WebP image." });
    }
    var name = key + extension;
    Directory.CreateDirectory(mapsDir);
    await using (var stream = File.Create(Path.Combine(mapsDir, name)))
    {
        await file.CopyToAsync(stream);
    }
    return Results.Ok(new { name });
});

// GET /api/places/maps/{name} – serve a saved room map or floor plan.
app.MapGet("/api/places/maps/{name}", (string name) =>
{
    var safe = PlaceStore.SafeMapName(name);
    var path = Path.Combine(mapsDir, safe);
    if (safe.Length == 0 || !File.Exists(path)) return Results.NotFound();
    var type = Path.GetExtension(safe) switch
    {
        ".png" => "image/png",
        ".jpg" or ".jpeg" => "image/jpeg",
        ".webp" => "image/webp",
        _ => "application/octet-stream",
    };
    return Results.File(path, type);
});

// ---- The WebGUI (built React app in wwwroot); unknown paths fall back to index.html so client-side routes work.
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapFallbackToFile("index.html");

app.Logger.LogInformation(
    "Player-d zone {Name} ({DanteName}) listening on port {Port}",
    zoneStore.Current.Name,
    zoneStore.Current.DanteName,
    zoneStore.Current.Port);
app.Logger.LogInformation(
    "Sign in at http://<host>:{Port}. The first-run password is in the log line above.",
    zoneStore.Current.Port);

app.Run();

public partial class Program;
