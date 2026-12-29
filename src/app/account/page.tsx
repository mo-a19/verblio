import type { Metadata } from "next";
import { requireUser } from "@/lib/session";
import { isChildEmail, usernameOf } from "@/lib/age";
import { accountAction } from "@/app/actions/student";
import { Form } from "@/components/form";
import { ZonePicker } from "@/components/client-bits";
export const metadata: Metadata = { title: "Account" };
export default async function Account() {
  const u = await requireUser();
  return <section className="band"><div className="narrow st" style={{ gap: 24 }}><h1>Your account</h1><p className="mut">{isChildEmail(u.email) ? `Username: ${usernameOf(u.email)}` : u.email}</p><Form action={accountAction} submit="Save"><label>Name<input name="name" defaultValue={u.name} maxLength={80} required autoComplete="name" /></label><label>Timezone<ZonePicker value={u.timezone} /></label>{u.teacher && <label className="ck" style={{ fontSize: 16 }}><input type="checkbox" name="moveHours" />Move my weekly teaching hours to this timezone too</label>}</Form><p><a href="/forgot-password">Change my password</a></p><p><a href="/api/v1/account/export">Download my data</a></p></div></section>;
}
