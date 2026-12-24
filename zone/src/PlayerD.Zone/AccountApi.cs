namespace PlayerD.Zone;

/// <summary>The sign-in, recovery, user and user group calls.</summary>
public static class AccountApi
{
    public static void MapAccounts(this WebApplication app, AuthStore auth)
    {
        app.MapGet("/api/auth/status", (HttpContext context) =>
        {
            var account = Who(auth, context);
            return Results.Ok(new
            {
                required = true,
                setupNeeded = auth.SetupNeeded,
                setupCodeRequired = auth.SetupCodeRequired,
                signedIn = account is not null,
                mustChange = account?.MustChange ?? false,
                needsRecovery = account?.NeedsRecovery ?? false,
                username = account?.Name,
                role = account?.Role,
            });
        });

        app.MapPost("/api/auth/setup", (SetupRequest request, HttpContext context) =>
            SignIn(context, auth.Setup(request.Code, request.Username, request.Password, request.Questions, Client(context))));

        app.MapPost("/api/auth/login", (LoginRequest request, HttpContext context) =>
            SignIn(context, auth.Login(request.Username, request.Password, Client(context))));

        app.MapPost("/api/auth/complete", (CompleteRequest request, HttpContext context) =>
            Signed(auth, context, account => Reply(auth.Complete(account.Name, request.NewPassword, request.Questions, Token(context)))));

        app.MapPost("/api/auth/change", (PasswordChange request, HttpContext context) =>
            Signed(auth, context, account => Reply(auth.ChangePassword(account.Name, request.CurrentPassword, request.NewPassword, Token(context)))));

        app.MapPost("/api/auth/recovery", (RecoveryRequest request, HttpContext context) =>
            Signed(auth, context, account => Reply(auth.NewRecovery(account.Name, request.Password, request.Questions))));

        app.MapPost("/api/auth/forgot/questions", (ForgotRequest request) =>
            auth.QuestionsFor(request.Username) is { } questions
                ? Results.Ok(new { questions })
                : Results.NotFound(new { error = "No recovery questions for that username." }));

        app.MapPost("/api/auth/forgot/answers", (ForgotRequest request) =>
            Reply(auth.ResetWithAnswers(request.Username, request.Answers, request.NewPassword)));

        app.MapPost("/api/auth/forgot/key", (ForgotRequest request, HttpContext context) =>
            Reply(auth.ResetWithKey(request.RecoveryKey, request.NewPassword, Client(context))));

        app.MapPost("/api/auth/logout", (HttpContext context) =>
        {
            auth.Revoke(Token(context));
            return SignedOut(context);
        });

        app.MapPost("/api/auth/logout-all", (HttpContext context) => Signed(auth, context, account =>
        {
            auth.RevokeAll(account.Name);
            return SignedOut(context);
        }));
    }

    /// <summary>Map these after the role check: it sets the signed-in account.</summary>
    public static void MapUsers(this WebApplication app, AuthStore auth)
    {
        app.MapGet("/api/users", () => Results.Ok(auth.Users()));

        app.MapPost("/api/users", (UserRequest request, HttpContext context) =>
            Reply(auth.AddUser(Actor(context), request.Username, request.Password, request.Role ?? Role.User, request.Groups)));

        app.MapPut("/api/users/{name}", (string name, UserRequest request, HttpContext context) =>
            Reply(auth.EditUser(Actor(context), name, request.Role, request.Groups, request.Password)));

        app.MapDelete("/api/users/{name}", (string name, HttpContext context) =>
            Reply(auth.RemoveUser(Actor(context), name)));

        app.MapGet("/api/usergroups", () => Results.Ok(auth.Groups()));

        app.MapPut("/api/usergroups/{name}", (string name, GroupRequest request, HttpContext context) =>
            Reply(auth.SaveGroup(Actor(context), name, request.Role ?? Role.User)));

        app.MapDelete("/api/usergroups/{name}", (string name, HttpContext context) =>
            Reply(auth.RemoveGroup(Actor(context), name)));
    }

    private static Account Actor(HttpContext context) => (Account)context.Items[nameof(Account)]!;

    private static string? Token(HttpContext context) => context.Request.Cookies[AuthStore.CookieName];

    private static string Client(HttpContext context) => context.Connection.RemoteIpAddress?.ToString() ?? "";

    private static Account? Who(AuthStore auth, HttpContext context) => auth.Who(Token(context));

    private static IResult Signed(AuthStore auth, HttpContext context, Func<Account, IResult> action) =>
        Who(auth, context) is { } account
            ? action(account)
            : Results.Json(new { error = "Sign in first." }, statusCode: 401);

    private static IResult Reply(AuthResult result) =>
        result.Error is null
            ? Results.Ok(new { username = result.Username, recoveryKey = result.RecoveryKey })
            : Results.Json(new { error = result.Error }, statusCode: result.Status);

    private static IResult SignIn(HttpContext context, AuthResult result)
    {
        if (result.Token is not null)
        {
            context.Response.Cookies.Append(AuthStore.CookieName, result.Token, new CookieOptions
            {
                HttpOnly = true,
                SameSite = SameSiteMode.Lax,
                Path = "/",
                MaxAge = AuthStore.SessionLife,
            });
        }
        return Reply(result);
    }

    private static IResult SignedOut(HttpContext context)
    {
        context.Response.Cookies.Delete(AuthStore.CookieName, new CookieOptions { Path = "/" });
        return Results.Ok(new { signedOut = true });
    }
}
