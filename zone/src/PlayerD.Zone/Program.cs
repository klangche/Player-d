using PlayerD.Zone;

var builder = WebApplication.CreateBuilder(args);

// Build configuration from docker-compose YAML env vars (step 2 seed).
var seed = ZoneSettings.From(
    builder.Configuration["PLAYERD_ZONE_NAME"],
    builder.Configuration["PLAYERD_DANTE_NAME"],
    builder.Configuration["PLAYERD_CHANNELS"],
    builder.Configuration["PLAYERD_SPEAKERS"],
    builder.Configuration["PLAYERD_HTTP_PORT"]);

// Zone configuration file on the named volume /config.
// After the first start the app keeps its own state here; the YAML
// values are no longer used for Name/DanteName/Channels/Speakers.
var zoneFile = builder.Configuration["PLAYERD_ZONE_FILE"] ?? "/config/zone.json";
var store = new ZoneStore(zoneFile, seed);

builder.WebHost.UseUrls($"http://+:{store.Current.Port}");

var app = builder.Build();

var version = app.Configuration["PLAYERD_VERSION"] ?? "dev";

// Health check (always serves current version).
app.MapGet("/api/health", () => Results.Ok(new { status = "ok", version }));

// GET /api/zone – returns the current zone settings (app state or YAML seed).
app.MapGet("/api/zone", () => Results.Ok(store.Current));

// PUT /api/zone – the web page can edit Name/DanteName/Channels/Speakers.
// The port stays in the YAML and is never changed via this endpoint.
app.MapPut("/api/zone", (ZoneEdit update) =>
{
    // Basic validation (same rules as From).
    if (string.IsNullOrWhiteSpace(update.Name)) return Results.BadRequest(new { error = "Name is required." });
    if (string.IsNullOrWhiteSpace(update.DanteName)) return Results.BadRequest(new { error = "Dante name is required." });
    if (update.Channels < 1 || update.Channels > 256) return Results.BadRequest(new { error = "Channels must be 1..256." });
    var speakers = (update.Speakers ?? new List<string>())
        .Select(s => s.Trim())
        .Where(s => s.Length > 0)
        .ToList();
    if (speakers.Count == 0) return Results.BadRequest(new { error = "At least one speaker is required." });
    var next = new ZoneSettings(update.Name, update.DanteName, update.Channels, speakers, store.Current.Port);
    store.Update(next);
    return Results.Ok(next);
});

// The WebGUI (built React app in wwwroot); unknown paths fall back to index.html so client-side routes work.
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapFallbackToFile("index.html");

app.Logger.LogInformation(
    "Player-d zone {Name} ({DanteName}) listening on port {Port}",
    store.Current.Name,
    store.Current.DanteName,
    store.Current.Port);

app.Run();

public partial class Program;