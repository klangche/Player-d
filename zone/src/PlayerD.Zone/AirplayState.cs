namespace PlayerD.Zone;

/// <summary>Status of the AirPlay receiver, held in memory.</summary>
public sealed class AirplayStore
{
    private readonly object _gate = new();

    public string Status { get; private set; } = "stopped";

    public void SetStatus(string status)
    {
        lock (_gate)
        {
            Status = string.IsNullOrWhiteSpace(status) ? "stopped" : status;
        }
    }
}
