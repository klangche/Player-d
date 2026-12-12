using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class GroupStoreTests : IDisposable
{
    private readonly string _dir;
    private readonly string _path;

    public GroupStoreTests()
    {
        _dir = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_dir);
        _path = Path.Combine(_dir, "groups.json");
    }

    public void Dispose()
    {
        try { Directory.Delete(_dir, true); } catch { }
    }

    private static ZoneGroupState State(
        IReadOnlyList<ZoneGroup> groups,
        IReadOnlyList<ZoneLink>? links = null) => new() { Groups = groups, Links = links ?? new List<ZoneLink>() };

    [Fact]
    public void Linked_zones_and_links_survive_a_restart()
    {
        var store = new GroupStore(_path);
        var state = State(
            new[]
            {
                new ZoneGroup { Slug = "garden", Name = "Garden party", Master = 60, Sends = new Dictionary<string, int> { ["showroom"] = 55, ["kitchen"] = 80 } },
            },
            new[] { new ZoneLink { ZoneSlug = "showroom", GroupSlug = "garden" }, new ZoneLink { ZoneSlug = "kitchen", GroupSlug = "garden" } });

        Assert.Null(store.Replace(state));

        var second = new GroupStore(_path);

        var group = Assert.Single(second.Current.Groups!);
        Assert.Equal("Garden party", group.Name);
        Assert.Equal(80, group.Sends!["kitchen"]);
        Assert.Equal(2, second.Current.Links!.Count);
        Assert.Contains(second.Current.Links!, link => link.ZoneSlug == "kitchen");
    }

    [Fact]
    public void A_group_needs_a_name()
    {
        var store = new GroupStore(_path);

        var error = store.Replace(State(new[] { new ZoneGroup { Slug = "party", Name = " " } }));

        Assert.NotNull(error);
        Assert.Equal("all-zones", Assert.Single(store.Current.Groups!).Slug);
    }

    [Fact]
    public void First_start_seeds_the_All_zones_group()
    {
        var store = new GroupStore(_path);

        var group = Assert.Single(store.Current.Groups!);
        Assert.Equal("all-zones", group.Slug);
        Assert.Equal("All zones", group.Name);
        Assert.Empty(store.Current.Links!);
        Assert.True(File.Exists(_path));
    }

    [Fact]
    public void The_seed_is_not_written_again_after_the_groups_are_removed()
    {
        var store = new GroupStore(_path);
        Assert.Null(store.Replace(new ZoneGroupState()));

        var second = new GroupStore(_path);

        Assert.Empty(second.Current.Groups!);
        Assert.Empty(second.Current.Links!);
    }

    [Fact]
    public void A_link_must_point_to_an_existing_group()
    {
        var store = new GroupStore(_path);

        var error = store.Replace(State(
            new[] { new ZoneGroup { Slug = "party", Name = "Party" } },
            new[] { new ZoneLink { ZoneSlug = "studio", GroupSlug = "missing" } }));

        Assert.NotNull(error);
        Assert.Single(store.Current.Groups!);
        Assert.Empty(store.Current.Links!);
    }

    [Fact]
    public void Levels_are_kept_between_zero_and_hundred()
    {
        var store = new GroupStore(_path);

        Assert.Null(store.Replace(State(new[]
        {
            new ZoneGroup { Slug = "party", Name = "Party", Master = 180, Sends = new Dictionary<string, int> { ["showroom"] = 140 } },
        })));

        var group = Assert.Single(store.Current.Groups!);
        Assert.Equal(100, group.Master);
        Assert.Equal(100, group.Sends!["showroom"]);
    }
}
