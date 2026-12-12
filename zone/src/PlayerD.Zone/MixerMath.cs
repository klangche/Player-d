namespace PlayerD.Zone;

/// <summary>
/// Mixer math. Every level is an attenuation in dB: 0 dB is full and
/// -60 dB is silence. The applied gain of a source on a speaker is the
/// sum of the source, speaker and master levels.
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

    /// <summary>The linear gain of one source, before the speaker trim.</summary>
    public static double SourceGain(int source, bool muted) =>
        muted ? 0 : Linear(source);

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
