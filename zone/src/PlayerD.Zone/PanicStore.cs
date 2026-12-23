namespace PlayerD.Zone;

/// <summary>
/// The PANIC switch: while it is on, every speaker output is silent.
/// The switch is a file in the state folder, so a restart or a power
/// cut does not turn the sound back on.
/// </summary>
public sealed class PanicStore
{
    private readonly string _path;
    private volatile bool _active;

    public PanicStore(string path)
    {
        _path = path;
        _active = File.Exists(path);
    }

    public bool Active => _active;

    public void Set(bool active)
    {
        if (active)
        {
            // Silence first: saving may fail, stopping must not.
            _active = true;
            var folder = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(folder))
            {
                Directory.CreateDirectory(folder);
            }
            File.WriteAllText(_path, "");
        }
        else
        {
            File.Delete(_path);
            _active = false;
        }
    }
}
