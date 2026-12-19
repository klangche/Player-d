using System.Net.NetworkInformation;

namespace PlayerD.Zone;

/// <summary>One host network interface shown in the Settings > Network list.</summary>
public sealed record NetworkInterfaceInfo(
    string Name,
    string Address,
    string Status);

/// <summary>
/// The host interface that Dante and Statime use. Stored as a plain
/// interface name in the state folder (dante-nic), so player-d-zone-start
/// can read it without a JSON parser.
/// </summary>
public sealed class DanteNetworkStore
{
    private readonly string _path;
    private readonly Func<IReadOnlyList<NetworkInterfaceInfo>> _interfaces;

    public DanteNetworkStore(
        string path,
        string? defaultNic,
        Func<IReadOnlyList<NetworkInterfaceInfo>>? interfaces = null)
    {
        _path = path;
        _interfaces = interfaces ?? DanteNetwork.Interfaces;
        Current = Load(path) ?? (string.IsNullOrWhiteSpace(defaultNic) ? "eth0" : defaultNic.Trim());
    }

    public string Current { get; private set; }

    public IReadOnlyList<NetworkInterfaceInfo> Interfaces() => _interfaces();

    /// <summary>Returns null when saved, or an error message.</summary>
    public string? Save(string? nic)
    {
        var clean = (nic ?? "").Trim();
        if (clean.Length == 0) return "Dante NIC is required.";
        if (!_interfaces().Any(item => string.Equals(item.Name, clean, StringComparison.Ordinal)))
        {
            return $"Network interface {clean} was not found.";
        }
        try
        {
            var directory = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
            File.WriteAllText(_path, clean + "\n");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return $"Cannot save the Dante NIC: {ex.Message}";
        }
        Current = clean;
        return null;
    }

    private static string? Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return null;
            var text = File.ReadAllText(path).Trim();
            return text.Length > 0 ? text : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

}

public static class DanteNetwork
{
    public static IReadOnlyList<NetworkInterfaceInfo> Interfaces()
    {
        var list = new List<NetworkInterfaceInfo>();
        foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (adapter.NetworkInterfaceType == NetworkInterfaceType.Loopback)
            {
                continue;
            }
            var address = adapter.GetIPProperties().UnicastAddresses
                .FirstOrDefault(item => item.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
                ?.Address.ToString() ?? "";
            list.Add(new NetworkInterfaceInfo(
                adapter.Name,
                address,
                adapter.OperationalStatus.ToString()));
        }
        return list.OrderBy(item => item.Name, StringComparer.Ordinal).ToList();
    }
}

/// <summary>Body of PUT /api/network.</summary>
public sealed record NetworkEdit
{
    public string? DanteNic { get; init; }
}
