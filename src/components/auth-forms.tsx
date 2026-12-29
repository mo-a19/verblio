"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient, safeNext } from "@/lib/auth-client";
import { ageOn, CHILD_DOMAIN, isChildEmail, loginId } from "@/lib/age";
function useSubmit(fn: (d: FormData) => Promise<string | void>) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return { error, busy, onSubmit: async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError("");
    try { setError((await fn(new FormData(e.currentTarget))) ?? ""); } catch { setError("We couldn't reach the server. Please try again."); }
    setBusy(false);
  } };
}
const Problem = ({ text }: { text: string }) => (text ? <p className="err" role="alert">{text}</p> : null);
const said = (e: { status: number; message?: string }) => (e.status === 429 ? "Too many attempts. Please wait a minute and try again." : (e.message ?? "Please check the form and try again."));
export const TestMail = () => <p className="note">Test mode: emails aren't really sent. <a href="/dev/mail">Open the test mailbox</a>.</p>;
export function Login() {
  const router = useRouter(), next = safeNext(useSearchParams().get("next"));
  const f = useSubmit(async (d) => {
    const { error } = await authClient.signIn.email({ email: loginId(String(d.get("email"))), password: String(d.get("password")), callbackURL: next });
    if (error) return error.status === 403 && /verif/i.test(error.message ?? "") ? (isChildEmail(loginId(String(d.get("email")))) ? "Your account isn't on yet. Please ask your parent or guardian to check their email from us." : "Please confirm your email first. We've just sent you a new link.") : said(error);
    router.replace(next); router.refresh();
  });
  return <form className="form" onSubmit={f.onSubmit}>
    <label>Email or username<input name="email" autoCapitalize="none" autoComplete="username" required /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
    <Problem text={f.error} /><button className="blue" disabled={f.busy}>{f.busy ? "Logging in…" : "Log in"}</button>
  </form>;
}
export function Register({ teacher = false }: { teacher?: boolean }) {
  const router = useRouter(), next = useSearchParams().get("next"), [birth, setBirth] = useState(""), age = ageOn(birth), young = !teacher && age !== null && age < 18;
  const f = useSubmit(async (d) => {
    const name = String(d.get("name")).trim(), username = `${name.normalize("NFKD").toLowerCase().replace(/[^a-z]/g, "").slice(0, 12) || "student"}-${10000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000)}`;
    const email = young ? username + CHILD_DOMAIN : String(d.get("email"));
    const { error } = await authClient.signUp.email({ name, email, birthDate: birth, ...(young ? { guardianEmail: String(d.get("guardian")) } : {}), password: String(d.get("password")), wantsToTeach: teacher, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, callbackURL: teacher ? "/teach/profile" : safeNext(next) });
    if (error) return said(error);
    router.push(young ? `/verify-email?username=${username}` : "/verify-email");
  });
  return <form className="form" onSubmit={f.onSubmit}>
    <label>Date of birth<input name="birth" type="date" value={birth} max={new Date().toISOString().slice(0, 10)} min="1900-01-01" onChange={(e) => setBirth(e.target.value)} autoComplete="bday" required suppressHydrationWarning /></label>
    <label>{young ? "First name or nickname" : "Your name"}<input name="name" autoComplete={young ? "off" : "name"} maxLength={young ? 30 : 80} required /></label>
    {young ? <label>Your parent's or guardian's email<input name="guardian" type="email" autoComplete="off" required /><span className="mut sm">We'll ask them if you can join.</span></label> : <label>Email<input name="email" type="email" autoComplete="email" required /></label>}
    <label>Password<input name="password" type="password" autoComplete="new-password" minLength={10} required aria-describedby="pwh" /><span id="pwh" className="mut sm">At least 10 characters</span></label>
    {!young && <label className="ck" style={{ fontSize: 16 }}><input type="checkbox" required /><span>I accept the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a></span></label>}
    <Problem text={f.error} /><button className="go" disabled={f.busy}>{f.busy ? "Creating…" : teacher ? "Start my application" : "Create account"}</button>
  </form>;
}
export function Forgot() {
  const [sent, setSent] = useState(false);
  const f = useSubmit(async (d) => { const { error } = await authClient.requestPasswordReset({ email: loginId(String(d.get("email"))), redirectTo: "/reset-password" }); if (error) return said(error); setSent(true); });
  if (sent) return <p className="ok" role="status">If that account exists, a reset link is on its way. For students under 18, it goes to their parent.</p>;
  return <form className="form" onSubmit={f.onSubmit}><label>Email or username<input name="email" autoCapitalize="none" autoComplete="username" required /></label><Problem text={f.error} /><button className="blue" disabled={f.busy}>Send reset link</button></form>;
}
export function Reset() {
  const token = useSearchParams().get("token"), router = useRouter();
  const f = useSubmit(async (d) => { const { error } = await authClient.resetPassword({ newPassword: String(d.get("password")), token: token! }); if (error) return said(error); router.push("/login?reset=1"); });
  if (!token) return <p className="err">This link is incomplete or has expired. <a href="/forgot-password">Ask for a new one</a>.</p>;
  return <form className="form" onSubmit={f.onSubmit}><label>New password<input name="password" type="password" autoComplete="new-password" minLength={10} required /></label><Problem text={f.error} /><button className="blue" disabled={f.busy}>Save new password</button></form>;
}
export function LogOut() {
  return <button onClick={async () => { await authClient.signOut(); location.href = "/"; }}>Log out</button>;
}
