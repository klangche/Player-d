using PlayerD.Zone;

var builder = WebApplication.CreateBuilder(args);

var settings = ZoneSettings.From(
    builder.Configuration["PLAYERD_ZONE_NAME"],
    builder.Configuration["PLAYERD_DANTE_NAME"],
    builder.Configuration["PLAYERD_CHANNELS"],
    builder.Configuration["PLAYERD_SPEAKERS"],
    builder.Configuration["PLAYERD_HTTP_PORT"]);

builder.WebHost.UseUrls($"http://+:{settings.Port}");

var app = builder.Build();

var version = app.Configuration["PLAYERD_VERSION"] ?? "dev";

app.MapGet("/api/health", () => Results.Ok(new { status = "ok", version }));

// Read-only zone settings from the stack YAML (step 2).
app.MapGet("/api/zone", () => Results.Ok(settings));

// The WebGUI (built React app in wwwroot); unknown paths fall back to
// index.html so client-side routes work.
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapFallbackToFile("index.html");

app.Logger.LogInformation(
    "Player-d zone {Name} ({DanteName}) listening on port {Port}",
    settings.Name,
    settings.DanteName,
    settings.Port);

app.Run();

public partial class Program;
