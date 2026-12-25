using System.Text.Json;
using System.Text.Json.Serialization;

namespace PlayerD.Zone;

/// <summary>What a user may do. Each role can do all that the ones below it can.</summary>
[JsonConverter(typeof(RoleJson))]
public enum Role
{
    /// <summary>Plays: zone levels, mute and source.</summary>
    User,
    /// <summary>User+: also the mixer and linked zones.</summary>
    UserPlus,
    /// <summary>Also places, speakers, zone and network settings, and users below admin.</summary>
    Admin,
    /// <summary>Also admins and super admins.</summary>
    SuperAdmin,
}

/// <summary>Roles are written as "user", "userplus", "admin" and "superadmin".</summary>
public sealed class RoleJson : JsonStringEnumConverter<Role>
{
    public RoleJson() : base(new Lower(), allowIntegerValues: false) { }

    private sealed class Lower : JsonNamingPolicy
    {
        public override string ConvertName(string name) => name.ToLowerInvariant();
    }
}

/// <summary>The one place that says which role an /api call needs.</summary>
public static class Permissions
{
    public static Role Needed(string method, PathString path)
    {
        if (path.StartsWithSegments("/api/panic/pages")) return Role.Admin;
        if (path.StartsWithSegments("/api/users") || path.StartsWithSegments("/api/usergroups")) return Role.Admin;
        if (HttpMethods.IsGet(method) || HttpMethods.IsHead(method)) return Role.User;
        if (path.StartsWithSegments("/api/levels")) return Role.User;
        if (path.StartsWithSegments("/api/mixer") || path.StartsWithSegments("/api/groups")) return Role.UserPlus;
        // Every other change is setup.
        return Role.Admin;
    }
}

/// <summary>The signed-in user. In a request it is in HttpContext.Items.</summary>
public sealed record Account(string Name, Role Role, bool MustChange, bool NeedsRecovery);

/// <summary>A user group gives its members a role.</summary>
public sealed record UserGroup(string Name, Role Role);

public sealed record UserView(string Name, Role Role, Role EffectiveRole, IReadOnlyList<string> Groups, bool Pending);

/// <summary>The outcome of an account action. Error is null when it worked.</summary>
public sealed record AuthResult
{
    public string? Error { get; init; }
    public int Status { get; init; } = 200;
    public string? Token { get; init; }
    public string? Username { get; init; }
    public string? RecoveryKey { get; init; }
}

public sealed record QuestionAnswer
{
    public string? Question { get; init; }
    public string? Answer { get; init; }
}

public sealed record SetupRequest(string? Code, string? Username, string? Password, List<QuestionAnswer>? Questions);
public sealed record LoginRequest(string? Username, string? Password);
public sealed record PasswordChange(string? CurrentPassword, string? NewPassword);
public sealed record CompleteRequest(string? NewPassword, List<QuestionAnswer>? Questions);
public sealed record RecoveryRequest(string? Password, List<QuestionAnswer>? Questions);
public sealed record ForgotRequest(string? Username, List<string>? Answers, string? RecoveryKey, string? NewPassword);
public sealed record UserRequest(string? Username, string? Password, Role? Role, List<string>? Groups);
public sealed record GroupRequest(Role? Role);
