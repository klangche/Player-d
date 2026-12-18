using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Xunit;

namespace PlayerD.Zone.Tests;

public class PlaceApiTests
{
    private record Place(string Slug, string Building, string Floor, string Room, string Zone, string Map, string Direction, double? X, double? Y);
    private record Plan(string Building, string Floor, string Map);
    private record PlaceState(List<Place> Zones, List<Plan> Plans);
    private record MapResult(string Name);

    [Fact]
    public async Task Places_need_a_session()
    {
        using var factory = new ZoneAppFactory();

        var response = await factory.CreateClient().GetAsync("/api/places");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Seed_zone_shows_without_a_location()
    {
        using var factory = new ZoneAppFactory();
        var client = factory.CreateSignedInClient();

        var state = await client.GetFromJsonAsync<PlaceState>("/api/places");

        var zone = Assert.Single(state!.Zones);
        Assert.False(string.IsNullOrWhiteSpace(zone.Zone));
        Assert.False(string.IsNullOrWhiteSpace(zone.Slug));
        Assert.Equal("", zone.Building);
        Assert.Equal("", zone.Floor);
        Assert.Equal("", zone.Room);
    }

    [Fact]
    public async Task Places_can_be_saved_and_read_back()
    {
        using var factory = new ZoneAppFactory();
        var client = factory.CreateSignedInClient();

        var save = await client.PutAsJsonAsync("/api/places", new
        {
            zones = new[]
            {
                new
                {
                    slug = "showroom",
                    building = " Main building ",
                    floor = "Ground floor",
                    room = "Showroom",
                    zone = "Showroom",
                    map = "room-showroom.png",
                    direction = "East",
                    x = 12.5,
                    y = 20.0,
                },
            },
            plans = new[] { new { building = "Main building", floor = "Ground floor", map = "floor-main-building-ground-floor.png" } },
        });

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var saved = await save.Content.ReadFromJsonAsync<PlaceState>();
        var zone = Assert.Single(saved!.Zones);
        Assert.Equal("Main building", zone.Building);
        Assert.Equal("east", zone.Direction);
        Assert.Equal(12.5, zone.X);
        Assert.Equal("floor-main-building-ground-floor.png", Assert.Single(saved.Plans).Map);

        var read = await client.GetFromJsonAsync<PlaceState>("/api/places");
        Assert.Equal("Showroom", Assert.Single(read!.Zones).Zone);
    }

    [Theory]
    [InlineData("", "Ground floor", "Showroom", "Showroom", "Building")]
    [InlineData("Main building", "", "Showroom", "Showroom", "Floor")]
    [InlineData("Main building", "Ground floor", "", "Showroom", "Room")]
    [InlineData("Main building", "Ground floor", "Showroom", "", "Zone name")]
    public async Task A_zone_without_a_required_field_is_rejected(string building, string floor, string room, string zone, string word)
    {
        using var factory = new ZoneAppFactory();
        var client = factory.CreateSignedInClient();

        var save = await client.PutAsJsonAsync("/api/places", new
        {
            zones = new[]
            {
                new { slug = "showroom", building, floor, room, zone, map = "", direction = "east", x = (double?)null, y = (double?)null },
            },
            plans = Array.Empty<object>(),
        });

        Assert.Equal(HttpStatusCode.BadRequest, save.StatusCode);
        Assert.Contains(word, await save.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task An_unknown_link_direction_is_rejected()
    {
        using var factory = new ZoneAppFactory();
        var client = factory.CreateSignedInClient();

        var save = await client.PutAsJsonAsync("/api/places", new
        {
            zones = new[]
            {
                new { slug = "showroom", building = "Main building", floor = "Ground floor", room = "Showroom", zone = "Showroom", map = "", direction = "up", x = (double?)null, y = (double?)null },
            },
            plans = Array.Empty<object>(),
        });

        Assert.Equal(HttpStatusCode.BadRequest, save.StatusCode);
    }

    [Fact]
    public async Task A_map_can_be_uploaded_and_served()
    {
        using var factory = new ZoneAppFactory();
        var client = factory.CreateSignedInClient();
        var bytes = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };
        using var content = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        content.Add(file, "file", "plan.png");

        var post = await client.PostAsync("/api/places/maps?key=room-showroom", content);

        Assert.Equal(HttpStatusCode.OK, post.StatusCode);
        var body = await post.Content.ReadFromJsonAsync<MapResult>();
        Assert.Equal("room-showroom.png", body!.Name);

        var get = await client.GetAsync("/api/places/maps/room-showroom.png");
        Assert.Equal(HttpStatusCode.OK, get.StatusCode);
        Assert.Equal("image/png", get.Content.Headers.ContentType!.MediaType);
        Assert.Equal(bytes, await get.Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task A_map_must_be_a_supported_image_with_a_key()
    {
        using var factory = new ZoneAppFactory();
        var client = factory.CreateSignedInClient();

        using var gif = new MultipartFormDataContent();
        gif.Add(new ByteArrayContent(new byte[] { 0x47, 0x49, 0x46 }), "file", "plan.gif");
        var badType = await client.PostAsync("/api/places/maps?key=room-showroom", gif);
        Assert.Equal(HttpStatusCode.BadRequest, badType.StatusCode);

        using var png = new MultipartFormDataContent();
        png.Add(new ByteArrayContent(new byte[] { 0x89, 0x50 }), "file", "plan.png");
        var noKey = await client.PostAsync("/api/places/maps", png);
        Assert.Equal(HttpStatusCode.BadRequest, noKey.StatusCode);
    }
}
