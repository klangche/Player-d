using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace PlayerD.Zone;

/// <summary>
/// User accounts, user groups and web sessions. Only hashes are stored:
/// passwords, recovery answers, recovery keys and session tokens. The file
/// is accounts.json beside the auth.json of older installs, which is read
/// once and left as it is. A session lasts 30 days and survives a restart.
/// </summary>
public sealed class AuthStore
{
    /// <summary>The session cookie name. HttpOnly, so scripts cannot read it.</summary>
    public const string CookieName = "pd_session";

    public static readonly TimeSpan SessionLife = TimeSpan.FromDays(30);
    public static readonly TimeSpan LockTime = TimeSpan.FromMinutes(5);

    private const int Iterations = 100_000;
    private const int MinLength = 10;
    private const int MaxAttempts = 5;
    private const int QuestionCount = 3;

    // No 0/O, 1/l/i: the recovery key may be typed by hand.
    private const string Alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

    private readonly string _path;
    private readonly string? _setupCode;
    private readonly object _gate = new();
    private readonly Dictionary<string, (int Count, long Until)> _failures = new();
    private readonly State _state;

    /// <param name="legacyPath">The auth.json of an install with one admin password.</param>
    /// <param name="setupCode">
    /// When set (PLAYERD_ADMIN_PASSWORD), the setup page also asks for it, so
    /// that nobody else on the network can create the first account.
    /// </param>
    /// <param name="reset">True: the super admins are removed and the setup page opens again.</param>
    public AuthStore(string legacyPath, string? setupCode, bool reset)
    {
        _path = Path.ChangeExtension(legacyPath, ".accounts.json");
        _setupCode = string.IsNullOrWhiteSpace(setupCode) ? null : setupCode.Trim();

        var saved = Load<State>(_path);
        // Never treat a damaged file as "no accounts": that would open the
        // setup to anyone and overwrite every account.
        if (saved is null && File.Exists(_path))
        {
            throw new InvalidOperationException($"Cannot read {_path}. Restore it from a backup, or delete it to start over.");
        }
        _state = saved ?? new State();
        if (saved is null && !reset)
        {
            Migrate(legacyPath);
        }
        if (reset)
        {
            var removed = _state.Users.Where(user => user.Role == Role.SuperAdmin).Select(user => user.Name).ToList();
            _state.Users.RemoveAll(user => removed.Contains(user.Name));
            _state.Sessions.RemoveAll(session => removed.Contains(session.User));
            Save();
        }
    }

    /// <summary>True until a super admin exists: the web page shows the setup.</summary>
    public bool SetupNeeded
    {
        get { lock (_gate) return !_state.Users.Any(user => user.Role == Role.SuperAdmin); }
    }

    public bool SetupCodeRequired => _setupCode is not null;

    // ---- Sign in, setup and sessions ----

    /// <summary>Creates the first super admin with its recovery data.</summary>
    public AuthResult Setup(string? code, string? username, string? password, List<QuestionAnswer>? questions, string client)
    {
        lock (_gate)
        {
            if (_state.Users.Any(user => user.Role == Role.SuperAdmin)) return Fail("The setup is already done.", 409);
            if (_setupCode is not null)
            {
                if (Locked("setup|" + client)) return TooMany();
                if (!SameText(code?.Trim() ?? "", _setupCode))
                {
                    Failed("setup|" + client);
                    return Fail("The setup code is not correct.", 401);
                }
            }

            var name = CleanName(username);
            var error = CheckName(name) ?? CheckPassword(password) ?? CheckQuestions(questions);
            if (error is not null) return Fail(error);
            if (Find(name) is not null) return Fail("That username is taken.");

            var user = new User { Name = name, Role = Role.SuperAdmin, Password = Secret.Of(password!) };
            var key = SetRecovery(user, questions!);
            _state.Users.Add(user);
            return new AuthResult { RecoveryKey = key, Token = NewSession(name), Username = name };
        }
    }

    public AuthResult Login(string? username, string? password, string client)
    {
        lock (_gate)
        {
            var name = CleanName(username);
            var attempt = $"login|{client}|{name}";
            if (Locked(attempt)) return TooMany();
            var user = Find(name);
            if (user is null || !user.Password.Matches(password ?? ""))
            {
                Failed(attempt);
                return Fail("Wrong username or password.", 401);
            }
            _failures.Remove(attempt);
            return new AuthResult { Token = NewSession(name), Username = name };
        }
    }

    /// <summary>The signed-in account for a session token, or null.</summary>
    public Account? Who(string? token)
    {
        if (string.IsNullOrEmpty(token)) return null;
        lock (_gate)
        {
            var hash = HashToken(token);
            var session = _state.Sessions.FirstOrDefault(item => item.Hash == hash && item.Expires > Now());
            var user = session is null ? null : Find(session.User);
            return user is null
                ? null
                : new Account(user.Name, EffectiveRole(user), user.MustChange, user.RecoveryKey is null);
        }
    }

    public void Revoke(string? token)
    {
        if (string.IsNullOrEmpty(token)) return;
        lock (_gate)
        {
            var hash = HashToken(token);
            if (_state.Sessions.RemoveAll(session => session.Hash == hash) > 0) Save();
        }
    }

    /// <summary>Drops every session of one user.</summary>
    public void RevokeAll(string username)
    {
        lock (_gate)
        {
            _state.Sessions.RemoveAll(session => session.User == username);
            Save();
        }
    }

    // ---- Own account ----

    /// <summary>Sets a new password and keeps only the given session of this user.</summary>
    public AuthResult ChangePassword(string username, string? current, string? next, string? keepToken)
    {
        lock (_gate)
        {
            var user = Find(username);
            if (user is null) return Fail("Sign in first.", 401);
            if (!user.Password.Matches(current ?? "")) return Fail("The current password is not correct.");
            var error = CheckPassword(next);
            if (error is not null) return Fail(error);
            if (user.Password.Matches(next!)) return Fail("The new password must be different from the current one.");

            user.Password = Secret.Of(next!);
            user.MustChange = false;
            KeepOnly(username, keepToken);
            Save();
            return new AuthResult { Username = username };
        }
    }

    /// <summary>
    /// The first sign-in of a new or migrated account: an own password when
    /// the old one was given by somebody else, and always the recovery data.
    /// </summary>
    public AuthResult Complete(string username, string? nextPassword, List<QuestionAnswer>? questions, string? keepToken)
    {
        lock (_gate)
        {
            var user = Find(username);
            if (user is null) return Fail("Sign in first.", 401);
            if (!user.MustChange && user.RecoveryKey is not null) return Fail("The account is already set up.", 409);
            var error = (user.MustChange ? CheckPassword(nextPassword) : null) ?? CheckQuestions(questions);
            if (error is not null) return Fail(error);
            if (user.MustChange)
            {
                if (user.Password.Matches(nextPassword!)) return Fail("The new password must be different from the current one.");
                user.Password = Secret.Of(nextPassword!);
                user.MustChange = false;
                KeepOnly(username, keepToken);
            }
            var key = SetRecovery(user, questions!);
            return new AuthResult { RecoveryKey = key, Username = username };
        }
    }

    /// <summary>New questions and a new recovery key, confirmed with the password.</summary>
    public AuthResult NewRecovery(string username, string? password, List<QuestionAnswer>? questions)
    {
        lock (_gate)
        {
            var user = Find(username);
            if (user is null) return Fail("Sign in first.", 401);
            if (user.MustChange) return Fail("Finish your account setup first.", 403);
            if (!user.Password.Matches(password ?? "")) return Fail("The current password is not correct.");
            var error = CheckQuestions(questions);
            if (error is not null) return Fail(error);
            return new AuthResult { RecoveryKey = SetRecovery(user, questions!), Username = username };
        }
    }

    // ---- Forgotten password ----

    /// <summary>The three questions of one user, or null when there are none.</summary>
    public IReadOnlyList<string>? QuestionsFor(string? username)
    {
        lock (_gate)
        {
            var user = Find(CleanName(username));
            return user is null || user.Questions.Count == 0 ? null : user.Questions.Select(item => item.Text).ToList();
        }
    }

    public AuthResult ResetWithAnswers(string? username, List<string>? answers, string? nextPassword)
    {
        lock (_gate)
        {
            var name = CleanName(username);
            var attempt = "answers|" + name;
            if (Locked(attempt)) return TooMany();
            var user = Find(name);
            var right = user is not null && user.Questions.Count == QuestionCount && answers?.Count == QuestionCount;
            // All answers are checked, so the time does not tell which one was wrong.
            for (var i = 0; right && i < QuestionCount; i++)
            {
                right &= user!.Questions[i].Answer.Matches(CleanAnswer(answers![i]));
            }
            if (!right)
            {
                Failed(attempt);
                return Fail("The answers are not correct.", 401);
            }
            _failures.Remove(attempt);
            return Reset(user!, nextPassword);
        }
    }

    /// <summary>The recovery key alone finds the account, so it also tells a forgotten username.</summary>
    public AuthResult ResetWithKey(string? recoveryKey, string? nextPassword, string client)
    {
        lock (_gate)
        {
            var attempt = "key|" + client;
            if (Locked(attempt)) return TooMany();
            var hash = HashToken(CleanKey(recoveryKey));
            var user = _state.Users.FirstOrDefault(item => item.RecoveryKey == hash);
            if (user is null)
            {
                Failed(attempt);
                return Fail("The recovery key is not correct.", 401);
            }
            return Reset(user, nextPassword);
        }
    }

    private AuthResult Reset(User user, string? nextPassword)
    {
        var error = CheckPassword(nextPassword);
        if (error is not null) return Fail(error);
        user.Password = Secret.Of(nextPassword!);
        user.MustChange = false;
        _state.Sessions.RemoveAll(session => session.User == user.Name);
        // The new password works at once, also after too many wrong tries.
        foreach (var attempt in _failures.Keys.Where(key => key.StartsWith("login|") && key.EndsWith("|" + user.Name)).ToList())
        {
            _failures.Remove(attempt);
        }
        // The used key stops working; the answers stay.
        var key = MakeKey();
        user.RecoveryKey = HashToken(CleanKey(key));
        Save();
        return new AuthResult { RecoveryKey = key, Username = user.Name };
    }

    // ---- Users and user groups (admins) ----

    public IReadOnlyList<UserView> Users()
    {
        lock (_gate)
        {
            return _state.Users
                .OrderBy(user => user.Name, StringComparer.Ordinal)
                .Select(user => new UserView(
                    user.Name, user.Role, EffectiveRole(user), user.Groups.ToList(), user.MustChange || user.RecoveryKey is null))
                .ToList();
        }
    }

    public IReadOnlyList<UserGroup> Groups()
    {
        lock (_gate) return _state.Groups.OrderBy(group => group.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    /// <summary>A new account. The given password must be changed at the first sign-in.</summary>
    public AuthResult AddUser(Account actor, string? username, string? password, Role role, List<string>? groups)
    {
        lock (_gate)
        {
            var name = CleanName(username);
            var error = CheckName(name) ?? CheckPassword(password) ?? CheckGroups(groups);
            if (error is not null) return Fail(error);
            if (Find(name) is not null) return Fail("That username is taken.");

            var user = new User { Name = name, Role = role, Password = Secret.Of(password!), MustChange = true, Groups = groups ?? new() };
            if (!MayManage(actor, EffectiveRole(user))) return Forbidden();
            _state.Users.Add(user);
            Save();
            return new AuthResult { Username = name };
        }
    }

    /// <summary>Changes role, groups or password. A null value stays as it is.</summary>
    public AuthResult EditUser(Account actor, string username, Role? role, List<string>? groups, string? password)
    {
        lock (_gate)
        {
            var user = Find(CleanName(username));
            if (user is null) return Fail("User not found.", 404);
            var error = CheckGroups(groups) ?? (password is null ? null : CheckPassword(password));
            if (error is not null) return Fail(error);

            var next = new User { Name = user.Name, Role = role ?? user.Role, Groups = groups ?? user.Groups };
            if (!MayManage(actor, EffectiveRole(user)) || !MayManage(actor, EffectiveRole(next))) return Forbidden();
            if (user.Role == Role.SuperAdmin && next.Role != Role.SuperAdmin && LastSuperAdmin(user))
            {
                return Fail("There must be at least one super admin.");
            }

            user.Role = next.Role;
            user.Groups = next.Groups;
            if (password is not null)
            {
                // The user picks an own password and recovery data again.
                user.Password = Secret.Of(password);
                user.MustChange = true;
                user.Questions = new();
                user.RecoveryKey = null;
                _state.Sessions.RemoveAll(session => session.User == user.Name);
            }
            Save();
            return new AuthResult { Username = user.Name };
        }
    }

    public AuthResult RemoveUser(Account actor, string username)
    {
        lock (_gate)
        {
            var user = Find(CleanName(username));
            if (user is null) return Fail("User not found.", 404);
            if (!MayManage(actor, EffectiveRole(user))) return Forbidden();
            if (user.Name == actor.Name) return Fail("You cannot delete your own account.");
            if (user.Role == Role.SuperAdmin && LastSuperAdmin(user)) return Fail("There must be at least one super admin.");
            _state.Users.Remove(user);
            _state.Sessions.RemoveAll(session => session.User == user.Name);
            Save();
            return new AuthResult { Username = user.Name };
        }
    }

    /// <summary>Creates a user group, or changes its role.</summary>
    public AuthResult SaveGroup(Account actor, string name, Role role)
    {
        lock (_gate)
        {
            var clean = name.Trim();
            if (clean.Length is 0 or > 40) return Fail("A group name of 1 to 40 characters is required.");
            if (role == Role.SuperAdmin) return Fail("A group cannot give the super admin role.");
            var old = FindGroup(clean);
            if (!MayManage(actor, role) || (old is not null && !MayManage(actor, old.Role))) return Forbidden();
            _state.Groups.Remove(old!);
            _state.Groups.Add(new UserGroup(old?.Name ?? clean, role));
            Save();
            return new AuthResult();
        }
    }

    public AuthResult RemoveGroup(Account actor, string name)
    {
        lock (_gate)
        {
            var group = FindGroup(name);
            if (group is null) return Fail("Group not found.", 404);
            if (!MayManage(actor, group.Role)) return Forbidden();
            _state.Groups.Remove(group);
            foreach (var user in _state.Users)
            {
                user.Groups.RemoveAll(item => string.Equals(item, group.Name, StringComparison.OrdinalIgnoreCase));
            }
            Save();
            return new AuthResult();
        }
    }

    // ---- Helpers ----

    /// <summary>A super admin manages everyone; an admin only the roles below admin.</summary>
    private static bool MayManage(Account actor, Role target) =>
        actor.Role == Role.SuperAdmin || (actor.Role == Role.Admin && target < Role.Admin);

    /// <summary>The highest of the user's own role and the roles of its groups.</summary>
    private Role EffectiveRole(User user) =>
        user.Groups.Select(FindGroup).Where(group => group is not null).Select(group => group!.Role)
            .Append(user.Role).Max();

    private bool LastSuperAdmin(User user) =>
        !_state.Users.Any(other => other != user && other.Role == Role.SuperAdmin);

    private User? Find(string name) => _state.Users.FirstOrDefault(user => user.Name == name);

    private UserGroup? FindGroup(string name) =>
        _state.Groups.FirstOrDefault(group => string.Equals(group.Name, name.Trim(), StringComparison.OrdinalIgnoreCase));

    private string? CheckGroups(List<string>? groups) =>
        groups?.FirstOrDefault(name => FindGroup(name) is null) is { } missing ? $"Unknown group: {missing}." : null;

    private static string CleanName(string? name) => (name ?? "").Trim().ToLowerInvariant();

    private static string? CheckName(string name) =>
        name.Length is < 3 or > 32 || !name.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '_')
            ? "The username must be 3 to 32 characters: a-z, 0-9, dot, dash or underscore."
            : null;

    private static string? CheckPassword(string? password) =>
        (password?.Length ?? 0) < MinLength ? $"The new password must be at least {MinLength} characters." : null;

    private static string? CheckQuestions(List<QuestionAnswer>? questions)
    {
        if (questions?.Count != QuestionCount
            || questions.Any(item => string.IsNullOrWhiteSpace(item.Question) || CleanAnswer(item.Answer).Length < 2))
        {
            return "Fill in three questions and an answer of at least 2 characters for each.";
        }
        return questions.Select(item => item.Question!.Trim().ToLowerInvariant()).Distinct().Count() == QuestionCount
            ? null
            : "Use three different questions.";
    }

    /// <summary>Answers match without regard to case and extra spaces.</summary>
    private static string CleanAnswer(string? answer) =>
        string.Join(' ', (answer ?? "").ToLowerInvariant().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    private static string CleanKey(string? key) =>
        new((key ?? "").ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());

    private string SetRecovery(User user, List<QuestionAnswer> questions)
    {
        var key = MakeKey();
        user.RecoveryKey = HashToken(CleanKey(key));
        user.Questions = questions
            .Select(item => new Question { Text = item.Question!.Trim(), Answer = Secret.Of(CleanAnswer(item.Answer)) })
            .ToList();
        Save();
        return key;
    }

    private string NewSession(string username)
    {
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .Replace('+', '-').Replace('/', '_').TrimEnd('=');
        _state.Sessions.RemoveAll(session => session.Expires <= Now());
        _state.Sessions.Add(new Session { User = username, Hash = HashToken(token), Expires = Now() + (long)SessionLife.TotalSeconds });
        Save();
        return token;
    }

    private void KeepOnly(string username, string? token)
    {
        var keep = string.IsNullOrEmpty(token) ? "" : HashToken(token);
        _state.Sessions.RemoveAll(session => session.User == username && session.Hash != keep);
    }

    private bool Locked(string attempt) =>
        _failures.TryGetValue(attempt, out var entry) && entry.Count >= MaxAttempts && entry.Until > Now();

    private void Failed(string attempt)
    {
        // Drop old entries, so made-up names do not grow the list for ever.
        foreach (var old in _failures.Where(item => item.Value.Until <= Now()).Select(item => item.Key).ToList())
        {
            _failures.Remove(old);
        }
        var count = _failures.TryGetValue(attempt, out var entry) && entry.Until > Now() ? entry.Count : 0;
        _failures[attempt] = (count + 1, Now() + (long)LockTime.TotalSeconds);
    }

    private static AuthResult Fail(string error, int status = 400) => new() { Error = error, Status = status };
    private static AuthResult Forbidden() => Fail("Your role does not allow this.", 403);
    private static AuthResult TooMany() => Fail("Too many tries. Wait 5 minutes and try again.", 429);

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeSeconds();

    private static string HashToken(string token) =>
        Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static bool SameText(string left, string right) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(left), Encoding.UTF8.GetBytes(right));

    /// <summary>Six groups of four characters, about 119 bits.</summary>
    private static string MakeKey()
    {
        var chars = new char[24];
        for (var i = 0; i < chars.Length; i++)
        {
            chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        }
        return string.Join('-', new string(chars).Chunk(4).Select(part => new string(part)));
    }

    /// <summary>The one admin password of an older install becomes the super admin "admin".</summary>
    private void Migrate(string legacyPath)
    {
        var old = Load<Legacy>(legacyPath);
        // A first-run password that was never changed is not an account.
        if (old is null || old.MustChange || string.IsNullOrEmpty(old.Hash)) return;
        _state.Users.Add(new User
        {
            Name = "admin",
            Role = Role.SuperAdmin,
            Password = new Secret { Salt = old.Salt ?? "", Hash = old.Hash },
        });
        Save();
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
            // A power cut must not leave half a file.
            File.WriteAllText(_path + ".tmp", JsonSerializer.Serialize(_state));
            File.Move(_path + ".tmp", _path, overwrite: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // The volume is not writable: keep the accounts and sessions in memory.
        }
    }

    private static T? Load<T>(string path) where T : class
    {
        try
        {
            return File.Exists(path) ? JsonSerializer.Deserialize<T>(File.ReadAllText(path)) : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    /// <summary>What accounts.json holds.</summary>
    private sealed class State
    {
        public string Version { get; set; } = "1.0";
        public List<User> Users { get; set; } = new();
        public List<UserGroup> Groups { get; set; } = new();
        public List<Session> Sessions { get; set; } = new();
    }

    private sealed class User
    {
        public string Name { get; set; } = "";
        public Role Role { get; set; }
        public Secret Password { get; set; } = new();
        public bool MustChange { get; set; }
        public List<string> Groups { get; set; } = new();
        public List<Question> Questions { get; set; } = new();
        public string? RecoveryKey { get; set; }
    }

    private sealed class Question
    {
        public string Text { get; set; } = "";
        public Secret Answer { get; set; } = new();
    }

    private sealed class Secret
    {
        public string Salt { get; set; } = "";
        public string Hash { get; set; } = "";

        public static Secret Of(string text)
        {
            var salt = RandomNumberGenerator.GetBytes(16);
            var hash = Rfc2898DeriveBytes.Pbkdf2(text, salt, Iterations, HashAlgorithmName.SHA256, 32);
            return new Secret { Salt = Convert.ToBase64String(salt), Hash = Convert.ToBase64String(hash) };
        }

        public bool Matches(string text)
        {
            if (text.Length == 0 || Salt.Length == 0 || Hash.Length == 0) return false;
            try
            {
                var expected = Convert.FromBase64String(Hash);
                var actual = Rfc2898DeriveBytes.Pbkdf2(text, Convert.FromBase64String(Salt), Iterations, HashAlgorithmName.SHA256, expected.Length);
                return CryptographicOperations.FixedTimeEquals(actual, expected);
            }
            catch (FormatException)
            {
                return false;
            }
        }
    }

    private sealed class Session
    {
        public string User { get; set; } = "";
        public string Hash { get; set; } = "";
        public long Expires { get; set; }
    }

    private sealed class Legacy
    {
        public string? Salt { get; set; }
        public string? Hash { get; set; }
        public bool MustChange { get; set; }
    }
}
