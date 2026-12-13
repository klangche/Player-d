using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>
/// The admin password and the web sessions. Only hashes are stored, in
/// /config/auth.json. The first start generates a password and prints it
/// to the log once; the first login must change it. A session lasts 30
/// days and survives a restart, because its hash is in the same file.
/// </summary>
public sealed class AuthStore
{
    /// <summary>The session cookie name. HttpOnly, so scripts cannot read it.</summary>
    public const string CookieName = "pd_session";

    public static readonly TimeSpan SessionLife = TimeSpan.FromDays(30);

    private const int Iterations = 100_000;
    private const int MinLength = 10;

    // No 0/O, 1/l/i: the password is read from a log and typed by hand.
    private const string Alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

    private readonly string _path;
    private State _state;

    /// <param name="fixedPassword">
    /// Used instead of a generated password on the first start and on a
    /// reset. Automated tests and CI set it; a normal install does not.
    /// </param>
    /// <param name="reset">True: a new password is made and printed again.</param>
    public AuthStore(string path, string? fixedPassword, bool reset)
    {
        _path = path;
        _state = Load(path) ?? new State();

        if (_state.Salt.Length == 0 || _state.Hash.Length == 0 || reset)
        {
            var secret = string.IsNullOrWhiteSpace(fixedPassword) ? MakePassword() : fixedPassword.Trim();
            SetPassword(secret, mustChange: true);
            NewPassword = secret;
        }
        else
        {
            Prune();
        }
    }

    /// <summary>The generated password for this start, or null when the file had one.</summary>
    public string? NewPassword { get; }

    /// <summary>True until the user has set a password of their own.</summary>
    public bool MustChange => _state.MustChange;

    /// <summary>Checks a password against the stored hash. Never stores the password.</summary>
    public bool Verify(string password)
    {
        if (string.IsNullOrEmpty(password) || _state.Salt.Length == 0 || _state.Hash.Length == 0)
        {
            return false;
        }
        try
        {
            var salt = Convert.FromBase64String(_state.Salt);
            var expected = Convert.FromBase64String(_state.Hash);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    /// <summary>Makes a session and returns its token. The token itself is never saved.</summary>
    public string CreateSession()
    {
        var token = Base64Url(RandomNumberGenerator.GetBytes(32));
        Prune();
        var sessions = _state.Sessions.ToList();
        sessions.Add(new Session { Hash = HashToken(token), Expires = Now() + (long)SessionLife.TotalSeconds });
        _state = _state with { Sessions = sessions };
        Save();
        return token;
    }

    public bool IsValidSession(string? token)
    {
        if (string.IsNullOrEmpty(token))
        {
            return false;
        }
        var hash = HashToken(token);
        return _state.Sessions.Any(session => session.Hash == hash && session.Expires > Now());
    }

    /// <summary>Sets a new password and keeps only the given session. Returns an error, or null.</summary>
    public string? ChangePassword(string currentPassword, string nextPassword, string? keepToken)
    {
        if (!Verify(currentPassword))
        {
            return "The current password is not correct.";
        }
        if (nextPassword.Length < MinLength)
        {
            return $"The new password must be at least {MinLength} characters.";
        }
        if (Verify(nextPassword))
        {
            return "The new password must be different from the current one.";
        }

        var keep = string.IsNullOrEmpty(keepToken) ? "" : HashToken(keepToken);
        var kept = _state.Sessions.Where(session => session.Hash == keep).ToList();
        SetPassword(nextPassword, mustChange: false);
        _state = _state with { Sessions = kept };
        Save();
        return null;
    }

    /// <summary>Drops every session. All devices must sign in again.</summary>
    public void RevokeAll()
    {
        _state = _state with { Sessions = new List<Session>() };
        Save();
    }

    public void Revoke(string? token)
    {
        if (string.IsNullOrEmpty(token))
        {
            return;
        }
        var hash = HashToken(token);
        var sessions = _state.Sessions.Where(session => session.Hash != hash).ToList();
        if (sessions.Count != _state.Sessions.Count)
        {
            _state = _state with { Sessions = sessions };
            Save();
        }
    }

    private void SetPassword(string password, bool mustChange)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, HashAlgorithmName.SHA256, 32);
        _state = new State
        {
            Salt = Convert.ToBase64String(salt),
            Hash = Convert.ToBase64String(hash),
            MustChange = mustChange,
        };
        Save();
    }

    private void Prune()
    {
        var live = _state.Sessions.Where(session => session.Expires > Now()).ToList();
        if (live.Count != _state.Sessions.Count)
        {
            _state = _state with { Sessions = live };
            Save();
        }
    }

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeSeconds();

    private static string HashToken(string token) =>
        Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=');

    /// <summary>Four groups of four characters, for example `k7m2-9qxa-w4pt-4h6r`.</summary>
    private static string MakePassword()
    {
        var chars = new char[16];
        for (var i = 0; i < chars.Length; i++)
        {
            chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        }
        var text = new string(chars);
        return string.Join('-', text[..4], text[4..8], text[8..12], text[12..]);
    }

    private void Save()
    {
        try
        {
            var directory = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory))
            {
                Directory.CreateDirectory(directory);
            }
            File.WriteAllText(_path, JsonSerializer.Serialize(_state));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // The volume is not writable: keep the password and sessions in memory.
        }
    }

    private static State? Load(string path)
    {
        try
        {
            if (!File.Exists(path))
            {
                return null;
            }
            var state = JsonSerializer.Deserialize<State>(File.ReadAllText(path));
            if (state is null)
            {
                return null;
            }
            return state with { Sessions = state.Sessions ?? new List<Session>() };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    /// <summary>What /config/auth.json holds. No password and no token, only hashes.</summary>
    private sealed record State
    {
        public string Salt { get; init; } = "";
        public string Hash { get; init; } = "";
        public bool MustChange { get; init; }
        public List<Session>? Sessions { get; init; } = new();
    }

    private sealed record Session
    {
        public string Hash { get; init; } = "";
        public long Expires { get; init; }
    }
}

/// <summary>The body of POST /api/auth/login.</summary>
public sealed record LoginRequest
{
    public string? Password { get; init; }
}

/// <summary>The body of POST /api/auth/change.</summary>
public sealed record PasswordChange
{
    public string? CurrentPassword { get; init; }
    public string? NewPassword { get; init; }
}
