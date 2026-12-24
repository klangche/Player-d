using PlayerD.Zone;
using Xunit;

namespace PlayerD.Zone.Tests;

public class DoctorTests
{
    [Fact]
    public void Finds_the_plugin_under_the_alsa_lib_folder()
    {
        var root = Directory.CreateTempSubdirectory("pd-doctor-").FullName;
        try
        {
            var alsa = Path.Combine(root, "usr/lib/x86_64-linux-gnu/alsa-lib");
            Directory.CreateDirectory(alsa);
            var plugin = Path.Combine(alsa, "libasound_module_pcm_inferno.so");
            File.WriteAllText(plugin, "");

            Assert.Equal(plugin, Doctor.FindAlsaPlugin(root));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void Missing_plugin_returns_null()
    {
        var root = Directory.CreateTempSubdirectory("pd-doctor-").FullName;
        try
        {
            Assert.Null(Doctor.FindAlsaPlugin(root));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void Cap_eff_is_read_from_proc_status()
    {
        var root = Directory.CreateTempSubdirectory("pd-doctor-").FullName;
        try
        {
            Directory.CreateDirectory(Path.Combine(root, "proc/self"));
            File.WriteAllText(Path.Combine(root, "proc/self/status"), "Name:\tzone\nCapEff:\t0000000000a80425fb\n");

            Assert.Equal(0x0000000000a80425fbUL, Doctor.ReadCapEff(Path.Combine(root, "proc/self/status")));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void Both_capabilities_in_cap_eff_pass()
    {
        var both = (1UL << Doctor.CapNetAdmin) | (1UL << Doctor.CapSysNice);

        Assert.Empty(Doctor.MissingCapabilities(both));
    }

    [Fact]
    public void Missing_capabilities_are_named()
    {
        Assert.Equal(new[] { "CAP_NET_ADMIN", "CAP_SYS_NICE" }, Doctor.MissingCapabilities(0));
        Assert.Equal(new[] { "CAP_SYS_NICE" }, Doctor.MissingCapabilities(1UL << Doctor.CapNetAdmin));
        Assert.Equal(new[] { "CAP_NET_ADMIN" }, Doctor.MissingCapabilities(1UL << Doctor.CapSysNice));
    }

    [Fact]
    public void A_running_process_is_found_in_proc()
    {
        var root = Directory.CreateTempSubdirectory("pd-doctor-").FullName;
        try
        {
            Directory.CreateDirectory(Path.Combine(root, "proc/42"));
            File.WriteAllText(Path.Combine(root, "proc/42/comm"), "statime\n");

            Assert.True(Doctor.HasProcess("statime", Path.Combine(root, "proc")));
            Assert.False(Doctor.HasProcess("librespot", Path.Combine(root, "proc")));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void Run_prints_one_line_per_check_and_fails_on_a_clean_host()
    {
        var root = Directory.CreateTempSubdirectory("pd-doctor-").FullName;
        try
        {
            var output = new StringWriter();

            var exit = Doctor.Run("no-such-nic", output, root);

            var text = output.ToString();
            Assert.Equal(1, exit);
            Assert.Contains("FAIL  ALSA plugin:", text);
            Assert.Contains("FAIL  Multicast:", text);
            Assert.Contains("check(s) failed.", text);
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Theory]
    [InlineData(true, true)]
    [InlineData(false, false)]
    public void A_port_in_use_passes_only_when_avahi_holds_it(bool avahiRuns, bool passes)
    {
        using var holder = new System.Net.Sockets.Socket(
            System.Net.Sockets.AddressFamily.InterNetwork,
            System.Net.Sockets.SocketType.Dgram,
            System.Net.Sockets.ProtocolType.Udp);
        holder.Bind(new System.Net.IPEndPoint(System.Net.IPAddress.Any, 0));
        var port = ((System.Net.IPEndPoint)holder.LocalEndPoint!).Port;

        Assert.Equal(passes, Doctor.CheckPort(port, avahiRuns).Passed);
    }
}
