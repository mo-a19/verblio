import type { Metadata } from "next";
import { Form } from "@/components/form";
import { contactAction } from "@/app/actions/public";
export const metadata: Metadata = { title: "Contact us" };
export default function Contact() {
  return <section className="band"><div className="narrow st" style={{ gap: 24 }}><h1>Contact us</h1><p>Tell us what you need and we'll reply by email.</p><Form action={contactAction} submit="Send message"><label>Your name<input name="name" maxLength={80} required autoComplete="name" /></label><label>Email<input name="email" type="email" required autoComplete="email" /></label><label>Message<textarea name="message" minLength={10} maxLength={3000} required /></label><input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999 }} /></Form></div></section>;
}
