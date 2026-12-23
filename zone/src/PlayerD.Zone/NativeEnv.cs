using System.Runtime.InteropServices;

namespace PlayerD.Zone;

/// <summary>
/// Sets an environment variable that native libraries can read. On Linux,
/// Environment.SetEnvironmentVariable only changes .NET's own copy, so the
/// Inferno ALSA plugin never saw it.
/// </summary>
public static class NativeEnv
{
    public static void Set(string name, string value)
    {
        Environment.SetEnvironmentVariable(name, value);
        if (!OperatingSystem.IsWindows() && setenv(name, value, 1) != 0)
        {
            throw new InvalidOperationException($"Could not set {name}.");
        }
    }

    [DllImport("libc", SetLastError = true)]
    private static extern int setenv(string name, string value, int overwrite);
}
