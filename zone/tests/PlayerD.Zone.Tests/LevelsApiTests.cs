using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace PlayerD.Zone.Tests;

public class LevelsApiTests(ZoneAppFactory factory)
    : IClassFixture<ZoneAppFactory>
{
    private record Value(int Level, bool Muted);
    private record Zone(int Master, bool Muted, string Active, Dictionary<string, Value> Sources, Dictionary<string, Value> Speakers);
    private record State(Dictionary<string, Zone> Zones);
    private record Route(int Input, int Output, int Level, bool Muted);
    private record MixerState(int Master, bool Muted, Dictionary<string, Value> Sources, Dictionary<string, Value> Speakers, List<Route> Matrix);
    private record MixerResponse(MixerState State);

    [Fact]
    public async Task Levels_need_a_session()
    {
        var response = await factory.CreateClient().GetAsync("/api/levels");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Levels_and_the_active_source_can_be_saved_and_read_back()
    {
        var client = factory.CreateSignedInClient();

        var save = await client.PutAsJsonAsync("/api/levels", new
        {
            zones = new Dictionary<string, object>
            {
                ["showroom"] = new
                {
                    master = -20,
                    muted = false,
                    active = "airplay",
                    sources = new Dictionary<string, object> { ["airplay"] = new { level = -30, muted = true } },
                    speakers = new Dictionary<string, object> { ["sp-1"] = new { level = -40, muted = false } },
                },
            },
        });

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var saved = await save.Content.ReadFromJsonAsync<State>();
        Assert.Equal("airplay", saved!.Zones["showroom"].Active);

        var read = await client.GetFromJsonAsync<State>("/api/levels");
        var zone = read!.Zones["showroom"];
        Assert.Equal(-20, zone.Master);
        Assert.Equal("airplay", zone.Active);
        Assert.True(zone.Sources["airplay"].Muted);
        Assert.Equal(-40, zone.Speakers["sp-1"].Level);
    }

    [Fact]
    public async Task Levels_for_the_current_zone_reach_the_audio_mixer_and_keep_the_matrix()
    {
        var client = factory.CreateSignedInClient();
        var matrix = await client.PutAsJsonAsync("/api/mixer", new
        {
            master = -12,
            muted = false,
            sources = new Dictionary<string, object> { ["dante"] = new { level = -12, muted = false } },
            speakers = new Dictionary<string, object>(),
            matrix = new[] { new { input = 2, output = 4, level = -6, muted = false } },
        });
        Assert.Equal(HttpStatusCode.OK, matrix.StatusCode);

        var save = await client.PutAsJsonAsync("/api/levels", new
        {
            zones = new Dictionary<string, object>
            {
                ["zone"] = new
                {
                    master = -25,
                    muted = false,
                    active = "dante",
                    sources = new Dictionary<string, object> { ["dante"] = new { level = -30, muted = false } },
                    speakers = new Dictionary<string, object> { ["sp-1"] = new { level = -35, muted = false } },
                },
            },
        });

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var mixer = await client.GetFromJsonAsync<MixerResponse>("/api/mixer");
        Assert.Equal(-25, mixer!.State.Master);
        Assert.Equal(-30, mixer.State.Sources["dante"].Level);
        Assert.Equal(-35, mixer.State.Speakers["1"].Level);
        Assert.False(mixer.State.Speakers.ContainsKey("sp-1"));
        Assert.Single(mixer.State.Matrix);
        Assert.Equal(4, mixer.State.Matrix[0].Output);
    }
}
