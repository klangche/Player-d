using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace PlayerD.Zone.Tests;

public class MixerApiTests(ZoneAppFactory factory)
    : IClassFixture<ZoneAppFactory>
{
    private record MixerValue(int Level, bool Muted);
    private record Route(int Input, int Output, int Level, bool Muted);
    private record State(int Master, bool Muted, Dictionary<string, MixerValue> Sources, Dictionary<string, MixerValue> Speakers, List<Route> Matrix);
    private record Layout(int TxChannels, int RxChannels, string DeviceName);
    private record Audio(bool Running);
    private record Mixer(State State, Layout Layout, Audio Audio);

    [Fact]
    public async Task Mixer_returns_levels_layout_and_audio_status()
    {
        var client = factory.CreateSignedInClient();

        var response = await client.GetAsync("/api/mixer");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var mixer = await response.Content.ReadFromJsonAsync<Mixer>();
        Assert.NotNull(mixer);
        Assert.True(mixer!.State.Master <= 0);
        Assert.True(mixer.Layout.TxChannels >= 1);
        Assert.True(mixer.Layout.RxChannels >= 1);
        Assert.False(string.IsNullOrWhiteSpace(mixer.Layout.DeviceName));
    }

    [Fact]
    public async Task Mixer_levels_can_be_saved_and_read_back()
    {
        var client = factory.CreateSignedInClient();

        var save = await client.PutAsJsonAsync("/api/mixer", new
        {
            master = -20,
            muted = false,
            sources = new Dictionary<string, object>
            {
                ["dante"] = new { level = -30, muted = true },
            },
            speakers = new Dictionary<string, object>
            {
                ["sp-1"] = new { level = -40, muted = false },
            },
            matrix = new[]
            {
                new { input = 2, output = 4, level = -6, muted = false },
            },
        });

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var saved = await save.Content.ReadFromJsonAsync<State>();
        Assert.Equal(-20, saved!.Master);
        Assert.True(saved.Sources["dante"].Muted);
        Assert.Equal(-40, saved.Speakers["sp-1"].Level);
        Assert.Single(saved.Matrix);
        Assert.Equal(2, saved.Matrix[0].Input);
        Assert.Equal(4, saved.Matrix[0].Output);
        Assert.Equal(-6, saved.Matrix[0].Level);

        var read = await client.GetFromJsonAsync<Mixer>("/api/mixer");
        Assert.Equal(-20, read!.State.Master);
        Assert.Single(read.State.Matrix);
    }
}
