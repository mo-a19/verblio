"use client";
import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "./auth";
export const authClient = createAuthClient({ plugins: [inferAdditionalFields<typeof auth>()] });
/** Only allows paths on this site, so a link can't send someone elsewhere after login. */
export const safeNext = (v: string | null, fallback = "/home") => (v && /^\/(?![/\\])/.test(v) ? v : fallback);
