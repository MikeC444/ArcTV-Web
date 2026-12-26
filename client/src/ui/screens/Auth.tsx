import { useCallback, useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { MdArrowBack, MdChevronRight, MdLock, MdMail, MdPerson, MdQrCode2, MdVisibility, MdVisibilityOff, MdWifiOff } from "react-icons/md";
import QRCode from "qrcode";
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { api, ApiClientError } from "../../lib/api";
import { routes } from "../../lib/routes";
import { useWideScreen } from "../../lib/useWideLayout";
import { DISPLAY_NAME_MAX, useAuth, validateCredentials, validateDisplayName, validateEmail, validateNewPassword, type SessionUser } from "../../state/auth";
import { ArcButton } from "../components/Buttons";
import { ArcLogo } from "../components/Logo";
import { PosterBackdrop } from "../components/PosterBackdrop";
import { SlideTabs } from "../components/SlideTabs";
import { FullScreenError, Spinner } from "../components/States";
import { PRIVACY_URL } from "../../domain/links";

/** Where to go once signed in: the deep link the person was heading to, else Home. */
function useAfterAuth(): () => void {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  return useCallback(() => navigate(from && from !== routes.auth ? from : "/", { replace: true }), [navigate, from]);
}

const intentOf = (value: string | undefined): "login" | "register" => (value === "register" ? "register" : "login");

/**
 * The page every sign-in step shares: the wall of posters and the logo stay put while the column in the middle swaps between the form (Log In or Sign Up),
 * the QR code and the password-reset steps. It is the same for everyone: it does not follow Settings → Layout, and phones have it too.
 */
export function AuthLayout() {
  return (
    <RedirectIfAuthed>
      <AuthFrame />
    </RedirectIfAuthed>
  );
}

/** The same page without sending a signed-in visitor away: the password-reset pages work whether or not this browser is signed in. */
export function AuthFrame() {
  return (
    <main className="authstart" id="main">
      <PosterBackdrop />
      <div className="authstart__col">
        <ArcLogo size={40} />
        <Outlet />
      </div>
    </main>
  );
}

/** A text field with its icon inside, and room for a button at its end. */
function Field({ icon, label, end, ...input }: { icon: ReactNode; label: string; end?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="authfield">
      <label className="sr-only" htmlFor={input.id}>{label}</label>
      <span className="authfield__icon" aria-hidden="true">{icon}</span>
      <input className="mfield" {...input} />
      {end}
    </div>
  );
}

const TABS = [
  { id: "login", label: "Log In" },
  { id: "register", label: "Sign Up" },
] as const;

/** Whole seconds left until `until` (ms epoch), ticking once a second; 0 when there is nothing to wait for. */
function useCountdown(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}

/** Log In and Sign Up on one page: email + password (+ display name when creating), or a QR code for a phone. Same validation rules as the TV. */
export function SignInScreen() {
  const { intent: raw } = useParams();
  const [mode, setMode] = useState<"login" | "register">(intentOf(raw));
  const login = useAuth((s) => s.loginWithPassword);
  const register = useAuth((s) => s.registerWithPassword);
  const afterAuth = useAfterAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set when the service says "too many attempts": the time (ms epoch) the button works again. */
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const waitLeft = useCountdown(waitUntil);
  const isRegister = mode === "register";
  const location = useLocation();
  const wide = useWideScreen();
  const notice = useAuth((s) => s.notice);
  const clearNotice = useAuth((s) => s.clearNotice);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (waitLeft > 0) return;
    const problem = (isRegister ? validateDisplayName(displayName) : null) ?? validateCredentials(email, password);
    if (problem) return setError(problem);
    clearNotice();
    setBusy(true);
    setError(null);
    try {
      if (isRegister) await register(email, password, displayName);
      else await login(email, password);
      afterAuth();
    } catch (e) {
      const err = e as ApiClientError;
      if (err.status === 429) {
        // The service only accepts a few sign-ins a minute, and every visitor of this site counts toward the same allowance. Pressing the
        // button again only uses more of it, so say how long to wait and keep the button off until then.
        const seconds = Math.min(Math.max(err.retryAfterSeconds ?? 30, 5), 90);
        setWaitUntil(Date.now() + seconds * 1000);
        setError(null);
      } else {
        setError(err.code === "invalid_credentials" ? "Invalid email or password." : err.message || "Something went wrong. Please try again.");
      }
      setBusy(false);
    }
  };

  useEffect(() => {
    document.title = `${isRegister ? "Sign up" : "Log in"} · Arc TV`;
  }, [isRegister]);

  const about = { "aria-invalid": error ? true : undefined, "aria-describedby": error ? "auth-error" : undefined };
  return (
    <div className="authpane">
      {notice ? <p className="authstart__notice" role="status">{notice}</p> : null}
      <div className="authpane__head">
        <h1>{isRegister ? "Create your account" : "Welcome back"}</h1>
        <p>{isRegister ? "One account for all your screens" : "Log in to pick up where you left off"}</p>
      </div>
      <SlideTabs className="stabs--auth" label="Log in or sign up" options={TABS} value={mode} onChange={(next) => { setMode(next); setError(null); }} />
      <form className="authform" onSubmit={submit} noValidate>
        <Field id="email" label="Email" icon={<MdMail />} {...about} type="email" inputMode="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} data-autofocus="true" autoCapitalize="none" spellCheck={false} />
        {isRegister ? (
          <>
            <Field id="name" label="Display name" icon={<MdPerson />} type="text" autoComplete="nickname" required aria-required="true" maxLength={DISPLAY_NAME_MAX} aria-invalid={error ? true : undefined} aria-describedby="name-hint" placeholder="Display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            <p id="name-hint" className="authform__hint">This is also the name of your first profile.</p>
          </>
        ) : null}
        <Field
          id="password"
          label="Password"
          icon={<MdLock />}
          {...about}
          type={visible ? "text" : "password"}
          autoComplete={isRegister ? "new-password" : "current-password"}
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          end={
            <button type="button" className="authfield__eye" aria-label={visible ? "Hide password" : "Show password"} title={visible ? "Hide" : "Show"} onClick={() => setVisible((v) => !v)}>
              {visible ? <MdVisibilityOff /> : <MdVisibility />}
            </button>
          }
        />
        {isRegister ? null : <Link className="authform__link" to={routes.forgotPassword}>Forgot your password?</Link>}
        {error ? <p id="auth-error" className="authform__error" role="alert">{error}</p> : null}
        {waitLeft > 0 ? (
          <p className="authform__error" role="alert">
            Too many sign-in attempts right now — ArcTV only accepts a few a minute, shared by everyone using this site. You can try again in {waitLeft} s.
          </p>
        ) : null}
        <ArcButton text={waitLeft > 0 ? `Try again in ${waitLeft} s` : busy ? (isRegister ? "Creating account…" : "Signing in…") : isRegister ? "Create Account" : "Log In"} icon={busy ? <Spinner small /> : null} variant="white" fullWidth type="submit" disabled={busy || waitLeft > 0} />
        {isRegister ? (
          <p className="authform__hint authform__hint--center">
            How we handle your data: <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Privacy Policy</a>
          </p>
        ) : null}
        <div className="authform__or" aria-hidden="true">or</div>
        {/* The code is only made when asked for: each one counts toward the few sign-ins a minute the service accepts. */}
        <ArcButton text={wide ? "Use your phone" : "Scan a QR code"} icon={<MdQrCode2 />} fullWidth onClick={() => { clearNotice(); navigate(routes.authQr(mode), { state: location.state }); }} />
      </form>
    </div>
  );
}

const POLL_INTERVAL_MS = 2500;
const MAX_CONSECUTIVE_FAILURES = 4;

/**
 * QrSignInScreen.kt — this browser shows a QR code; the person scans it with their phone, which opens ArcTV's own
 * activation page to sign in or create the account. The browser polls every 2.5 s and is signed in the moment the phone
 * finishes. An expired code is silently replaced.
 */
export function QrSignInScreen() {
  const { intent: raw } = useParams();
  const intent = intentOf(raw);
  const navigate = useNavigate();
  const location = useLocation();
  const completeQr = useAuth((s) => s.completeQr);
  const afterAuth = useAfterAuth();
  const [state, setState] = useState<{ kind: "loading" } | { kind: "ready"; activationUrl: string; qr: string } | { kind: "error"; message: string }>({ kind: "loading" });
  const [degraded, setDegraded] = useState(false);
  const generation = useRef(0);

  const start = useCallback(async () => {
    const gen = ++generation.current;
    setState({ kind: "loading" });
    setDegraded(false);
    let session: { token: string; activationUrl: string; expiresAt: string };
    try {
      session = await api("/auth/qr/create", { method: "POST", body: {}, authFlow: true });
      const qr = await QRCode.toDataURL(session.activationUrl, { margin: 1, width: 560, color: { dark: "#000000", light: "#ffffff" }, errorCorrectionLevel: "M" });
      if (gen !== generation.current) return;
      setState({ kind: "ready", activationUrl: session.activationUrl, qr });
    } catch (e) {
      if (gen === generation.current) setState({ kind: "error", message: (e as Error).message || "Couldn't reach the server." });
      return;
    }
    const expires = Date.parse(session.expiresAt);
    let failures = 0;
    while (gen === generation.current) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      if (gen !== generation.current) return;
      if (Date.now() >= expires) return void start();
      try {
        const result = await api<{ status: string; user?: SessionUser }>(`/auth/qr/status?token=${encodeURIComponent(session.token)}`, { authFlow: true });
        failures = 0;
        setDegraded(false);
        if (result.status === "completed" && result.user) {
          completeQr(result.user);
          afterAuth();
          return;
        }
        if (result.status === "expired" || result.status === "not_found" || result.status === "consumed") return void start();
      } catch (e) {
        if (e instanceof ApiClientError && e.status === 429) continue;
        if (++failures >= MAX_CONSECUTIVE_FAILURES) setDegraded(true);
      }
    }
  }, [completeQr, afterAuth]);

  useEffect(() => {
    const token = generation;
    void start();
    return () => {
      token.current++;
    };
  }, [start]);

  return (
    <div className="authpane">
      {state.kind === "loading" ? <div className="authqr authqr--wait"><Spinner /></div> : null}
      {state.kind === "error" ? <FullScreenError message={state.message} onRetry={() => void start()} /> : null}
      {state.kind === "ready" ? (
        <>
          <div className="authpane__head">
            <h1>{intent === "register" ? "Scan to create your account" : "Scan to sign in"}</h1>
            <p>Point your phone&rsquo;s camera at the code. This page carries on by itself.</p>
          </div>
          <img className="qr" src={state.qr} alt={`QR code that opens ${state.activationUrl}`} width={280} height={280} />
          <p className="authform__hint authform__hint--center">
            Or open <a href={state.activationUrl} target="_blank" rel="noopener noreferrer">{state.activationUrl}</a>
          </p>
          <p className="authform__hint authform__hint--center">The code refreshes by itself if it expires.</p>
          {degraded ? <p className="authform__hint authform__hint--center" role="status"><MdWifiOff aria-hidden="true" /> Can&rsquo;t reach the server. Still trying…</p> : null}
        </>
      ) : null}
      <ArcButton text="Use email and password" icon={<MdArrowBack />} fullWidth onClick={() => navigate(routes.authPassword(intent), { state: location.state })} />
    </div>
  );
}

/** Guards the signed-in app: signed-out visitors are sent to the welcome screen and returned to where they were heading. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const status = useAuth((s) => s.status);
  const init = useAuth((s) => s.init);
  const location = useLocation();
  if (status === "signedOut") return <Navigate to={routes.auth} replace state={{ from: location.pathname + location.search }} />;
  if (status === "offline") return <FullScreenError title="You're offline" message="ArcTV can't reach its servers and there's no saved session on this browser yet. Check your connection and try again." onRetry={() => void init()} />;
  if (status === "unknown") return <div className="gate" aria-busy="true"><ArcLogo size={32} /></div>;
  return <>{children}</>;
}

/** Browsing is open to everyone: only the first paint waits (to learn whether a session exists). Play, My List and Settings use RequireAuth. */
export function AllowGuests({ children }: { children: React.ReactNode }) {
  const status = useAuth((s) => s.status);
  if (status === "unknown") return <div className="gate" aria-busy="true"><ArcLogo size={32} /></div>;
  return <>{children}</>;
}

/** Signed-in people never see the auth screens. */
export function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const status = useAuth((s) => s.status);
  if (status === "signedIn") return <Navigate to="/" replace />;
  if (status === "unknown") return <div className="gate" aria-busy="true"><ArcLogo size={32} /></div>;
  return <>{children}</>;
}

/** "Forgot your password?": asks the account to email a one-time link. Says the same whether or not the address has an account. */
export function ForgotPasswordScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = validateEmail(email);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await api("/auth/password/forgot", { method: "POST", body: { email: email.trim() }, authFlow: true });
      setSent(true);
    } catch (e) {
      const err = e as ApiClientError;
      setError(err.status === 429 ? "Too many requests right now. Please wait a minute and try again." : err.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const toLogIn = <ArcButton text="Back to log in" icon={<MdArrowBack />} compact onClick={() => navigate(routes.authPassword("login"))} />;
  if (sent) {
    return (
      <div className="authpane">
        <div className="authform">
          <h1>Check your email</h1>
          <p className="authform__lead" role="status">
            If {email.trim()} has an Arc TV account, we&rsquo;ve sent it a link to choose a new password. The link works once, for 1 hour. If you don&rsquo;t see it, check your spam folder.
          </p>
          <div>{toLogIn}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="authpane">
      <form className="authform" onSubmit={submit} noValidate>
        <h1>Reset your password</h1>
        <p className="authform__lead">Enter your account&rsquo;s email and we&rsquo;ll send you a link to choose a new password.</p>
        <Field id="forgot-email" label="Email" icon={<MdMail />} type="email" inputMode="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? "forgot-error" : undefined} data-autofocus="true" autoCapitalize="none" spellCheck={false} />
        {error ? <p id="forgot-error" className="authform__error" role="alert">{error}</p> : null}
        <ArcButton text={busy ? "Sending…" : "Send reset link"} icon={<MdMail />} variant="white" fullWidth type="submit" disabled={busy} />
        <div>{toLogIn}</div>
      </form>
    </div>
  );
}

/** The page the emailed link opens: choose a new password. The token comes from the address's #fragment and is taken out of it at once. */
export function ResetPasswordScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const signedIn = useAuth((s) => s.status === "signedIn");
  const markSignedOut = useAuth((s) => s.markSignedOut);
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token") ?? "");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // keep the one-time token out of the browser's history
  useEffect(() => {
    if (location.hash) navigate(location.pathname, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = validateNewPassword(password, again);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await api("/auth/password/reset", { method: "POST", body: { token, newPassword: password }, authFlow: true });
      setDone(true);
      if (signedIn) markSignedOut(); // every session was signed out, this browser's too
    } catch (e) {
      const err = e as ApiClientError;
      setError(err.status === 429 ? "Too many requests right now. Please wait a minute and try again." : err.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const toLogIn = <ArcButton text="Log in" icon={<MdPerson />} variant="white" fullWidth onClick={() => navigate(routes.authPassword("login"))} />;
  if (done) {
    return (
      <div className="authpane">
        <div className="authform">
          <h1>Password changed</h1>
          <p className="authform__lead" role="status">For your security, every device has been signed out. Log in with your new password.</p>
          {toLogIn}
        </div>
      </div>
    );
  }
  if (!token) {
    return (
      <div className="authpane">
        <div className="authform">
          <h1>This link isn&rsquo;t complete</h1>
          <p className="authform__lead">Open the link from the email again, or ask for a new one.</p>
          <ArcButton text="Ask for a new link" icon={<MdMail />} variant="white" fullWidth onClick={() => navigate(routes.forgotPassword)} />
        </div>
      </div>
    );
  }
  return (
    <div className="authpane">
      <form className="authform" onSubmit={submit} noValidate>
        <h1>Choose a new password</h1>
        <Field id="reset-password" label="New password" icon={<MdLock />} type={visible ? "text" : "password"} autoComplete="new-password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? "reset-error" : undefined} data-autofocus="true" />
        <Field id="reset-again" label="New password again" icon={<MdLock />} type={visible ? "text" : "password"} autoComplete="new-password" placeholder="New password again" value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? "reset-error" : undefined} />
        <div>
          <ArcButton text={visible ? "Hide Password" : "Show Password"} icon={visible ? <MdVisibilityOff /> : <MdVisibility />} compact onClick={() => setVisible((v) => !v)} />
        </div>
        {error ? <p id="reset-error" className="authform__error" role="alert">{error}</p> : null}
        {error && /expired|invalid/i.test(error) ? <ArcButton text="Ask for a new link" icon={<MdMail />} compact onClick={() => navigate(routes.forgotPassword)} /> : null}
        <ArcButton text={busy ? "Saving…" : "Save new password"} icon={<MdLock />} variant="white" fullWidth type="submit" disabled={busy} />
      </form>
    </div>
  );
}

/** Change the signed-in account's password, on its own page (Settings → Account opens it in a new tab). Every other device is signed out; this one stays in. */
export function ChangePasswordScreen() {
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    document.title = "Change password · Arc TV";
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (current === "") return setError("Enter your current password.");
    const problem = validateNewPassword(next, again);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await api("/auth/password/change", { method: "POST", body: { currentPassword: current, newPassword: next } });
      setDone(true);
    } catch (e) {
      const err = e as ApiClientError;
      setError(err.status === 429 ? "Too many attempts right now. Please wait a minute and try again." : err.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="authpane">
        <div className="authform">
          <h1>Password changed</h1>
          <p className="authform__lead" role="status">Your other devices have been signed out. You&rsquo;re still signed in here, and you can close this tab.</p>
          <ArcButton text="Go to Arc TV" icon={<MdChevronRight />} variant="white" fullWidth onClick={() => navigate("/")} />
        </div>
      </div>
    );
  }
  return (
    <div className="authpane">
      <form className="authform" onSubmit={submit} noValidate>
        <h1>Change your password</h1>
        <Field id="pw-current" label="Current password" icon={<MdLock />} type={visible ? "text" : "password"} autoComplete="current-password" placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? "pw-error" : undefined} data-autofocus="true" />
        <Field id="pw-new" label="New password" icon={<MdLock />} type={visible ? "text" : "password"} autoComplete="new-password" placeholder="New password (at least 8 characters)" value={next} onChange={(e) => setNext(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? "pw-error" : undefined} />
        <Field id="pw-again" label="New password again" icon={<MdLock />} type={visible ? "text" : "password"} autoComplete="new-password" placeholder="New password again" value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? "pw-error" : undefined} />
        <div>
          <ArcButton text={visible ? "Hide Passwords" : "Show Passwords"} icon={visible ? <MdVisibilityOff /> : <MdVisibility />} compact onClick={() => setVisible((v) => !v)} />
        </div>
        {error ? <p id="pw-error" className="authform__error" role="alert">{error}</p> : null}
        <ArcButton text={busy ? "Saving…" : "Save new password"} icon={<MdLock />} variant="white" fullWidth type="submit" disabled={busy} />
        <p className="authform__hint authform__hint--center">Your other devices will be signed out. Forgot your current password? Sign out and choose &ldquo;Forgot your password?&rdquo;.</p>
      </form>
    </div>
  );
}
