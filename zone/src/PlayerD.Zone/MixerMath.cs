namespace PlayerD.Zone;

/// <summary>
/// Mixer math. Every level is an attenuation in dB: 0 dB is full and
/// -60 dB is silence. The zone max is a ceiling on the applied gain.
/// </summary>
public static class MixerMath
{
    public const int MinDb = -60;
    public const int MaxDb = 0;

    public static int ClampDb(int db) => Math.Clamp(db, MinDb, MaxDb);

    /// <summary>dB to a linear gain. -60 dB and lower is silence.</summary>
    public static double Linear(int db)
    {
        var clamped = ClampDb(db);
        return clamped <= MinDb ? 0 : Math.Pow(10, clamped / 20.0);
    }

    /// <summary>
    /// The applied gain in dB for one source on one speaker. The zone max
    /// (master) is a ceiling: the source and speaker levels add up, but
    /// the result never exceeds the zone max.
    /// </summary>
    public static int GainDb(int master, int source, int speaker) =>
        ClampDb(Math.Min(ClampDb(master), ClampDb(source) + ClampDb(speaker)));

    /// <summary>The applied linear gain; a mute is silence.</summary>
    public static double Gain(int master, int source, int speaker, bool muted) =>
        muted ? 0 : Linear(GainDb(master, source, speaker));

    /// <summary>The linear gain of one source, capped at the zone max.</summary>
    public static double SourceGain(int master, int source, bool muted) =>
        muted ? 0 : Linear(Math.Min(ClampDb(master), ClampDb(source)));

    /// <summary>
    /// The linear gain of one speaker. The zone max (master) is a ceiling
    /// on the speaker level.
    /// </summary>
    public static double SpeakerGain(int master, int speaker, bool muted) =>
        muted ? 0 : Linear(Math.Min(ClampDb(master), ClampDb(speaker)));

    /// <summary>
    /// Adds one interleaved s32le source to the stereo bus. One channel
    /// feeds both sides; two or more channels use the first two.
    /// </summary>
    public static void AddSource(
        float[] left,
        float[] right,
        ReadOnlySpan<byte> pcm,
        int frames,
        int channels,
        double gain)
    {
        if (gain == 0 || channels <= 0 || frames <= 0)
        {
            return;
        }
        var count = Math.Min(frames, left.Length);
        for (var frame = 0; frame < count; frame++)
        {
            var index = frame * channels * 4;
            if (index + 4 > pcm.Length)
            {
                break;
            }
            var l = ToFloat(pcm, index);
            var r = channels == 1 ? l : ToFloat(pcm, index + 4);
            left[frame] += (float)(l * gain);
            right[frame] += (float)(r * gain);
        }
    }

    /// <summary>
    /// Adds the stereo local bus (Spotify, AirPlay and, when no matrix
    /// route exists, the old Dante sum) to one speaker slot of the TX
    /// channel bus. A mono output sums left and right.
    /// </summary>
    public static void AddStereoToOutput(
        float[] bus,
        int frames,
        int txChannels,
        int start,
        int speakerChannels,
        float[] left,
        float[] right,
        double gain)
    {
        if (gain == 0 || frames <= 0 || txChannels <= 0 || start < 0 || start >= txChannels)
        {
            return;
        }
        var count = Math.Min(frames, Math.Min(left.Length, bus.Length / txChannels));
        for (var frame = 0; frame < count; frame++)
        {
            var l = (float)(left[frame] * gain);
            var r = (float)(right[frame] * gain);
            var offset = frame * txChannels + start;
            if (speakerChannels == 1)
            {
                bus[offset] += (l + r) * 0.5f;
            }
            else
            {
                bus[offset] += l;
                if (start + 1 < txChannels)
                {
                    bus[offset + 1] += r;
                }
            }
        }
    }

    /// <summary>
    /// Adds one Dante input channel (RX) to one speaker output channel
    /// (TX). Both channel indexes are zero-based.
    /// </summary>
    public static void AddInputToOutput(
        float[] bus,
        ReadOnlySpan<byte> pcm,
        int frames,
        int rxChannels,
        int inputChannel,
        int txChannels,
        int outputChannel,
        double gain)
    {
        if (gain == 0 || frames <= 0 || rxChannels <= 0 || txChannels <= 0)
        {
            return;
        }
        if (inputChannel < 0 || inputChannel >= rxChannels || outputChannel < 0 || outputChannel >= txChannels)
        {
            return;
        }
        var count = Math.Min(frames, bus.Length / txChannels);
        for (var frame = 0; frame < count; frame++)
        {
            var index = (frame * rxChannels + inputChannel) * 4;
            if (index + 4 > pcm.Length)
            {
                break;
            }
            bus[frame * txChannels + outputChannel] += (float)(ToFloat(pcm, index) * gain);
        }
    }

    /// <summary>Writes the TX channel bus as interleaved s32le, with clipping.</summary>
    public static void WriteBus(Span<byte> pcm, float[] bus, int frames, int txChannels)
    {
        if (frames <= 0 || txChannels <= 0)
        {
            return;
        }
        var count = Math.Min(frames, bus.Length / txChannels);
        for (var frame = 0; frame < count; frame++)
        {
            for (var channel = 0; channel < txChannels; channel++)
            {
                var offset = (frame * txChannels + channel) * 4;
                if (offset + 4 > pcm.Length)
                {
                    return;
                }
                WriteSample(pcm, offset, bus[frame * txChannels + channel]);
            }
        }
    }

    /// <summary>
    /// Writes one speaker (mono or stereo) from the stereo bus into the
    /// interleaved s32le speaker output.
    /// </summary>
    public static void WriteSpeaker(
        Span<byte> pcm,
        int frames,
        int channels,
        int start,
        int speakerChannels,
        float[] left,
        float[] right,
        double gain)
    {
        if (gain == 0 || frames <= 0 || channels <= 0)
        {
            return;
        }
        var count = Math.Min(frames, left.Length);
        for (var frame = 0; frame < count; frame++)
        {
            var offset = (frame * channels + start) * 4;
            if (offset + 4 > pcm.Length)
            {
                break;
            }
            var l = left[frame] * (float)gain;
            var r = right[frame] * (float)gain;
            if (speakerChannels == 1)
            {
                WriteSample(pcm, offset, (l + r) * 0.5f);
            }
            else
            {
                WriteSample(pcm, offset, l);
                if (offset + 8 <= pcm.Length)
                {
                    WriteSample(pcm, offset + 4, r);
                }
            }
        }
    }

    public static float ToFloat(ReadOnlySpan<byte> pcm, int offset) =>
        BitConverter.ToInt32(pcm.Slice(offset, 4)) / 2147483648f;

    public static void WriteSample(Span<byte> pcm, int offset, float sample)
    {
        BitConverter.TryWriteBytes(pcm.Slice(offset, 4), ToInt32(sample));
    }

    /// <summary>Clips a float sample to the s32le range.</summary>
    public static int ToInt32(float sample)
    {
        if (sample >= 1f)
        {
            return int.MaxValue;
        }
        if (sample <= -1f)
        {
            return int.MinValue;
        }
        return (int)(sample * 2147483647f);
    }
}
