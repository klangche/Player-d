using Xunit;
using System.Runtime.InteropServices;

namespace PlayerD.Zone.Tests;

public class NativeEnvTests
{
    [Fact]
    public void Set_IsVisibleToNativeLibraries()
    {
        NativeEnv.Set("PLAYERD_TEST_NATIVE_ENV", "16");

        Assert.Equal("16", Marshal.PtrToStringAnsi(getenv("PLAYERD_TEST_NATIVE_ENV")));
    }

    [DllImport("libc")]
    private static extern IntPtr getenv(string name);
}
