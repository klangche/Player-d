using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;

namespace PlayerD.Zone;

/// <summary>One line of `player-d-zone doctor`: a check and its result.</summary>
public sealed record DoctorCheck(string Name, bool Passed, string Detail);

/// <summary>
/// `player-d-zone doctor`: checks that one zone can run on a VM, an LXC
/// container or bare metal. It prints one line per check (pass or FAIL) and
/// exits with 1 when any check fails. It never changes anything.
/// </summary>
public static class Doctor
{
    public const string PtpSocket = "/tmp/ptp-usrvclock";
    public const string MulticastGroup = "224.0.1.129";
    public const int AirplayPort = 5353;
    public const int CapNetAdmin = 12;
    public const int CapSysNice = 23;

    public static int Run(string? nic, TextWriter output, string root = "/")
    {
        var checks = new List<DoctorCheck>
        {
            CheckAlsaPlugin(root),
            CheckInfernoDevice(),
            CheckPtpClock(root),
            CheckMulticast(string.IsNullOrWhiteSpace(nic) ? "eth0" : nic.Trim()),
            CheckPort(AirplayPort, HasProcess("avahi-daemon", Path.Combine(root, "proc"))),
            CheckCapabilities(root),
        };

        foreach (var check in checks)
        {
            output.WriteLine($"{(check.Passed ? "pass" : "FAIL")}  {check.Name}: {check.Detail}");
        }

        var failed = checks.Count(check => !check.Passed);
        output.WriteLine(failed == 0 ? "All checks passed." : $"{failed} check(s) failed.");
        return failed == 0 ? 0 : 1;
    }

    // ---- checks ----

    private static DoctorCheck CheckAlsaPlugin(string root)
    {
        var found = FindAlsaPlugin(root);
        return found is null
            ? new DoctorCheck("ALSA plugin", false, "libasound_module_pcm_inferno.so not found under /usr/lib")
            : new DoctorCheck("ALSA plugin", true, found);
    }

    private static DoctorCheck CheckInfernoDevice()
    {
        try
        {
            var rc = SndPcmOpen(out var pcm, "inferno", 0, 0);
            if (rc < 0)
            {
                return new DoctorCheck("Inferno device", false, $"snd_pcm_open(\"inferno\") failed with error {rc}");
            }
            SndPcmClose(pcm);
            return new DoctorCheck("Inferno device", true, "opens");
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException)
        {
            return new DoctorCheck("Inferno device", false, "libasound.so.2 is not installed");
        }
    }

    private static DoctorCheck CheckPtpClock(string root)
    {
        var exists = PathExists(Path.Combine(root, PtpSocket.TrimStart('/')));
        var statime = HasProcess("statime", Path.Combine(root, "proc"));
        if (exists && statime)
        {
            return new DoctorCheck("PTP clock", true, $"{PtpSocket} exists and statime is running");
        }
        if (exists)
        {
            return new DoctorCheck("PTP clock", false, $"{PtpSocket} exists but statime is not running");
        }
        if (statime)
        {
            return new DoctorCheck("PTP clock", false, $"statime runs but {PtpSocket} is missing");
        }
        return new DoctorCheck("PTP clock", false, $"{PtpSocket} is missing and statime is not running");
    }

    private static DoctorCheck CheckMulticast(string nic)
    {
        var adapter = NetworkInterface.GetAllNetworkInterfaces()
            .FirstOrDefault(a => string.Equals(a.Name, nic, StringComparison.Ordinal));
        if (adapter is null)
        {
            return new DoctorCheck("Multicast", false, $"interface {nic} not found");
        }
        var address = adapter.GetIPProperties().UnicastAddresses
            .FirstOrDefault(a => a.Address.AddressFamily == AddressFamily.InterNetwork)?.Address;
        if (address is null)
        {
            return new DoctorCheck("Multicast", false, $"interface {nic} has no IPv4 address");
        }
        try
        {
            using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            socket.SetSocketOption(
                SocketOptionLevel.IP,
                SocketOptionName.AddMembership,
                new MulticastOption(IPAddress.Parse(MulticastGroup), address));
            return new DoctorCheck("Multicast", true, $"{MulticastGroup} joined on {nic} ({address})");
        }
        catch (Exception ex) when (ex is SocketException or ArgumentException)
        {
            return new DoctorCheck("Multicast", false, $"cannot join {MulticastGroup} on {nic}: {ex.Message}");
        }
    }

    /// <summary>The mDNS port is free, or held by avahi, which shares it.</summary>
    public static DoctorCheck CheckPort(int port, bool avahiRuns)
    {
        try
        {
            using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            socket.Bind(new IPEndPoint(IPAddress.Any, port));
            return new DoctorCheck($"Port {port}", true, "free");
        }
        catch (SocketException ex)
        {
            return avahiRuns && ex.SocketErrorCode == SocketError.AddressAlreadyInUse
                ? new DoctorCheck($"Port {port}", true, "used by avahi-daemon (expected)")
                : new DoctorCheck($"Port {port}", false, $"in use ({ex.SocketErrorCode})");
        }
    }

    private static DoctorCheck CheckCapabilities(string root)
    {
        var statusFile = Path.Combine(root.TrimEnd('/'), "proc/self/status");
        var capEff = ReadCapEff(statusFile);
        if (capEff is null)
        {
            return new DoctorCheck("Capabilities", false, "cannot read CapEff from /proc/self/status");
        }
        var missing = MissingCapabilities(capEff.Value);
        return missing.Count == 0
            ? new DoctorCheck("Capabilities", true, "CAP_NET_ADMIN and CAP_SYS_NICE present")
            : new DoctorCheck("Capabilities", false, $"missing {string.Join(", ", missing)}");
    }

    // ---- helpers (tested) ----

    public static string? FindAlsaPlugin(string root = "")
    {
        var lib = Path.Combine(root.TrimEnd('/'), "usr/lib");
        if (!Directory.Exists(lib))
        {
            return null;
        }
        var options = new EnumerationOptions
        {
            RecurseSubdirectories = true,
            MaxRecursionDepth = 3,
            IgnoreInaccessible = true,
        };
        return Directory.EnumerateFiles(lib, "libasound_module_pcm_inferno.so", options)
            .FirstOrDefault(path => Path.GetFileName(Path.GetDirectoryName(path)) == "alsa-lib");
    }

    /// <summary>Reads CapEff from a /proc/self/status file. Null when absent or not hex.</summary>
    public static ulong? ReadCapEff(string statusFile)
    {
        try
        {
            foreach (var line in File.ReadLines(statusFile))
            {
                if (line.StartsWith("CapEff:", StringComparison.Ordinal))
                {
                    return ulong.TryParse(line["CapEff:".Length..].Trim(), System.Globalization.NumberStyles.HexNumber, null, out var value)
                        ? value
                        : null;
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
        return null;
    }

    /// <summary>Names of the capabilities the zone needs that CapEff does not have.</summary>
    public static IReadOnlyList<string> MissingCapabilities(ulong capEff)
    {
        var missing = new List<string>();
        if ((capEff & (1UL << CapNetAdmin)) == 0)
        {
            missing.Add("CAP_NET_ADMIN");
        }
        if ((capEff & (1UL << CapSysNice)) == 0)
        {
            missing.Add("CAP_SYS_NICE");
        }
        return missing;
    }

    /// <summary>True when a process named <paramref name="comm"/> is running (read from /proc).</summary>
    public static bool HasProcess(string comm, string procRoot = "/proc")
    {
        if (!Directory.Exists(procRoot))
        {
            return false;
        }
        try
        {
            foreach (var dir in Directory.EnumerateDirectories(procRoot))
            {
                if (!int.TryParse(Path.GetFileName(dir), out _))
                {
                    continue;
                }
                try
                {
                    if (File.ReadAllText(Path.Combine(dir, "comm")).Trim() == comm)
                    {
                        return true;
                    }
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
        return false;
    }

    private static bool PathExists(string path)
    {
        try
        {
            File.GetAttributes(path);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    // ---- native ALSA ----

    [DllImport("libasound.so.2", EntryPoint = "snd_pcm_open")]
    private static extern int SndPcmOpen(out IntPtr pcm, string name, int stream, int mode);

    [DllImport("libasound.so.2", EntryPoint = "snd_pcm_close")]
    private static extern int SndPcmClose(IntPtr pcm);
}
