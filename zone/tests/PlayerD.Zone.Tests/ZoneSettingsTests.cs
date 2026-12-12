using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class ZoneSettingsTests
{
    [Fact]
    public void Defaults_keep_the_app_alive()
    {
        var zone = ZoneSettings.From(null, null, null, null, null);

        Assert.Equal("Zone", zone.Name);
        Assert.Equal("pd-zone", zone.DanteName);
        Assert.Equal(2, zone.Channels);
        Assert.Equal(new[] { "Main" }, zone.Speakers);
        Assert.Equal(8080, zone.Port);
    }

    [Fact]
    public void Reads_the_stack_yaml_values()
    {
        var zone = ZoneSettings.From(
            " Kitchen ",
            "pd-zone-kitchen",
            "8",
            "Ceiling L, Ceiling R, Sub",
            "8081");

        Assert.Equal("Kitchen", zone.Name);
        Assert.Equal("pd-zone-kitchen", zone.DanteName);
        Assert.Equal(8, zone.Channels);
        Assert.Equal(new[] { "Ceiling L", "Ceiling R", "Sub" }, zone.Speakers);
        Assert.Equal(8081, zone.Port);
    }

    [Theory]
    [InlineData("0", 2)]
    [InlineData("300", 2)]
    [InlineData("nope", 2)]
    [InlineData("64", 64)]
    public void Channel_count_is_between_1_and_256(string raw, int expected)
    {
        var zone = ZoneSettings.From(null, null, raw, null, null);

        Assert.Equal(expected, zone.Channels);
    }

    [Theory]
    [InlineData("0", 8080)]
    [InlineData("70000", 8080)]
    [InlineData("nope", 8080)]
    [InlineData("9090", 9090)]
    public void Port_is_valid_or_the_default(string raw, int expected)
    {
        var zone = ZoneSettings.From(null, null, null, null, raw);

        Assert.Equal(expected, zone.Port);
    }
}
