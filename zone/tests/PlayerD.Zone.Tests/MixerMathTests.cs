using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class MixerMathTests
{
    [Theory]
    [InlineData(0, 1)]
    [InlineData(-6, 0.501)]
    [InlineData(-20, 0.1)]
    [InlineData(-60, 0)]
    [InlineData(-100, 0)]
    public void Db_is_a_linear_gain(int db, double expected)
    {
        Assert.Equal(expected, MixerMath.Linear(db), 3);
    }

    [Theory]
    [InlineData(0, 0, 0, 0)]
    [InlineData(-12, 0, 0, -12)]
    [InlineData(-6, -18, -20, -44)]
    [InlineData(-12, -18, -40, -60)]
    [InlineData(-60, 0, 0, -60)]
    [InlineData(-80, 0, 0, -60)]
    public void Zone_volume_and_trims_add_up(int master, int source, int speaker, int expected)
    {
        Assert.Equal(expected, MixerMath.GainDb(master, source, speaker));
    }

    [Fact]
    public void Mute_is_silence()
    {
        Assert.Equal(0, MixerMath.Gain(-12, -18, -20, muted: true));
    }

    [Fact]
    public void One_channel_feeds_both_sides()
    {
        var pcm = new byte[4];
        BitConverter.TryWriteBytes(pcm, int.MaxValue / 2);
        var left = new float[1];
        var right = new float[1];

        MixerMath.AddSource(left, right, pcm, 1, 1, 1);

        Assert.Equal(0.5f, left[0], 3);
        Assert.Equal(left[0], right[0]);
    }

    [Fact]
    public void Two_channels_keep_left_and_right()
    {
        var pcm = new byte[8];
        BitConverter.TryWriteBytes(pcm.AsSpan(0, 4), int.MaxValue / 2);
        BitConverter.TryWriteBytes(pcm.AsSpan(4, 4), -int.MaxValue / 2);
        var left = new float[1];
        var right = new float[1];

        MixerMath.AddSource(left, right, pcm, 1, 2, 1);

        Assert.Equal(0.5f, left[0], 3);
        Assert.Equal(-0.5f, right[0], 3);
    }

    [Fact]
    public void Summed_sources_clip_at_the_s32_limits()
    {
        var left = new[] { 0.8f };
        var right = new[] { -0.8f };
        var output = new byte[4];

        MixerMath.WriteSpeaker(output, 1, 1, 0, 1, left, right, 1);

        Assert.Equal(0, BitConverter.ToInt32(output));
        Assert.Equal(int.MaxValue, MixerMath.ToInt32(2f));
        Assert.Equal(int.MinValue, MixerMath.ToInt32(-2f));
    }

    [Fact]
    public void A_matrix_route_feeds_one_input_to_one_output()
    {
        var rx = new byte[8];
        BitConverter.TryWriteBytes(rx.AsSpan(0, 4), int.MaxValue / 2);
        BitConverter.TryWriteBytes(rx.AsSpan(4, 4), -int.MaxValue / 2);
        var bus = new float[2];

        MixerMath.AddInputToOutput(bus, rx, 1, 2, 0, 2, 1, 1);
        MixerMath.AddInputToOutput(bus, rx, 1, 2, 1, 2, 0, 0.5);
        MixerMath.AddInputToOutput(bus, rx, 1, 2, 9, 2, 0, 1);

        Assert.Equal(MixerMath.ToInt32(-0.25f), MixerMath.ToInt32(bus[0]));
        Assert.Equal(MixerMath.ToInt32(0.5f), MixerMath.ToInt32(bus[1]));

        var output = new byte[8];
        MixerMath.WriteBus(output, bus, 1, 2);
        Assert.Equal(MixerMath.ToInt32(-0.25f), BitConverter.ToInt32(output, 0));
        Assert.Equal(MixerMath.ToInt32(0.5f), BitConverter.ToInt32(output, 4));
    }

    [Fact]
    public void The_stereo_bus_adds_to_a_mono_or_stereo_speaker_slot()
    {
        var left = new[] { 0.5f };
        var right = new[] { -0.25f };
        var bus = new float[4];

        MixerMath.AddStereoToOutput(bus, 1, 4, 1, 2, left, right, 1);
        MixerMath.AddStereoToOutput(bus, 1, 4, 3, 1, left, right, 1);

        Assert.Equal(0.5f, bus[1], 3);
        Assert.Equal(-0.25f, bus[2], 3);
        Assert.Equal(0.125f, bus[3], 3);
    }

    [Fact]
    public void A_stereo_speaker_writes_two_channels()
    {
        var left = new[] { 0.5f };
        var right = new[] { -0.5f };
        var output = new byte[16];

        MixerMath.WriteSpeaker(output, 1, 4, 1, 2, left, right, 1);

        Assert.Equal(MixerMath.ToInt32(0.5f), BitConverter.ToInt32(output.AsSpan(4, 4)));
        Assert.Equal(MixerMath.ToInt32(-0.5f), BitConverter.ToInt32(output.AsSpan(8, 4)));
    }
}
