using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class SiteLayoutTests
{
    private static ZoneSettings Zone(string name = "Showroom", int channels = 4) =>
        new(name, "pd-showroom", channels, new[] { "Yaml A", "Yaml B" }, 8080);

    private static PlaceZone Place(string slug, string name) =>
        new() { Slug = slug, Zone = name, Building = "Main", Floor = "Ground", Room = name };

    [Fact]
    public void Speaker_outputs_are_allocated_across_zones_in_place_order()
    {
        var places = new List<PlaceZone> { Place("showroom", "Showroom"), Place("kitchen", "Kitchen") };
        var patch = new List<DanteMap>
        {
            new() { Id = "a", ZoneName = "kitchen", Label = "Ceiling", Layout = "mono-lr" },
            new() { Id = "b", ZoneName = "Showroom", Label = "Front", Layout = "stereo" },
            new() { Id = "c", ZoneName = "Kitchen", Label = "Sub", Layout = "mono-lr" },
        };

        var layout = SiteLayout.From(Zone(), places, patch, 4, 48000);

        Assert.Equal(2, layout.Zones.Count);
        var showroom = layout.Zones[0];
        var kitchen = layout.Zones[1];
        Assert.True(showroom.Primary);
        Assert.False(kitchen.Primary);
        Assert.Equal("Showroom", showroom.Name);
        Assert.Equal("Kitchen", kitchen.Name);
        Assert.Equal(0, Assert.Single(showroom.Speakers, s => s.Id == "b").StartChannel);
        Assert.Equal(2, kitchen.Speakers[0].StartChannel);
        Assert.Equal("a", kitchen.Speakers[0].Id);
        Assert.Equal(3, kitchen.Speakers[1].StartChannel);
        Assert.Equal("c", kitchen.Speakers[1].Id);
        Assert.Equal(4, layout.TxChannels);
        Assert.Equal("pd-showroom", layout.DeviceName);
        Assert.Equal(4, layout.RxChannels);
    }

    [Fact]
    public void Labels_are_prefixed_with_the_zone_name_when_there_are_several_zones()
    {
        var places = new List<PlaceZone> { Place("showroom", "Showroom"), Place("kitchen", "Kitchen") };
        var patch = new List<DanteMap>
        {
            new() { Id = "a", ZoneName = "Showroom", Label = "Front", Layout = "stereo" },
            new() { Id = "b", ZoneName = "Kitchen", Label = "Ceiling", Layout = "mono-lr" },
        };

        var layout = SiteLayout.From(Zone(), places, patch, 2, 48000);

        Assert.Equal("Showroom / Front", layout.Speakers[0].Label);
        Assert.Equal("Kitchen / Ceiling", layout.Speakers[1].Label);
        Assert.Equal("Front", layout.Zones[0].Speakers[0].Label);
        Assert.Equal(2, layout.Speakers[1].StartChannel);
    }

    [Fact]
    public void One_zone_keeps_the_plain_speaker_labels()
    {
        var patch = new List<DanteMap>
        {
            new() { Id = "a", ZoneName = "Showroom", Label = "Front", Layout = "stereo" },
        };

        var layout = SiteLayout.From(Zone(), new List<PlaceZone>(), patch, 2, 48000);

        Assert.Single(layout.Zones);
        Assert.Equal("Front", layout.Speakers[0].Label);
    }

    [Fact]
    public void Yaml_speakers_are_the_primary_fallback_only()
    {
        var places = new List<PlaceZone> { Place("showroom", "Showroom"), Place("kitchen", "Kitchen") };
        var patch = new List<DanteMap>
        {
            new() { Id = "k", ZoneName = "Kitchen", Label = "Ceiling", Layout = "mono-lr" },
        };

        var layout = SiteLayout.From(Zone(), places, patch, 2, 48000);

        var showroom = layout.Zones[0];
        Assert.Equal(2, showroom.Speakers.Count);
        Assert.Equal("yaml-0", showroom.Speakers[0].Id);
        Assert.Equal("Yaml A", showroom.Speakers[0].Label);
        Assert.Equal(1, showroom.Speakers[1].StartChannel);
        Assert.Equal("k", layout.Zones[1].Speakers[0].Id);
        Assert.Equal(2, layout.Zones[1].Speakers[0].StartChannel);
        Assert.Equal(4, layout.TxChannels);
    }

    [Fact]
    public void A_patch_row_is_used_once_and_tx_is_capped_at_256()
    {
        var places = new List<PlaceZone> { Place("a", "A"), Place("b", "B") };
        var patch = new List<DanteMap>
        {
            new() { Id = "dup", ZoneName = "a", Label = "One", Layout = "mono-lr" },
        };
        var many = new List<DanteMap>();
        for (var i = 0; i < 300; i++)
        {
            many.Add(new DanteMap { Id = $"r{i}", ZoneName = "b", Label = $"S{i}", Layout = "mono-lr" });
        }

        var layout = SiteLayout.From(Zone("A", 2), places, patch.Concat(many).ToList(), 2, 48000);

        Assert.Single(layout.Zones[0].Speakers);
        Assert.Equal(255, layout.Zones[1].Speakers.Count);
        Assert.Equal(256, layout.TxChannels);
        Assert.Equal(255, layout.Zones[1].Speakers[^1].StartChannel);
    }
}
