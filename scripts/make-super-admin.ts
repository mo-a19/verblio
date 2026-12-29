/** Gives one confirmed account full control. Usage: npm run make-super-admin -- owner@example.com */
export {};
try { process.loadEnvFile(".env"); } catch {}
const { db } = await import("../src/lib/db"), email = process.argv[2]?.toLowerCase();
const u = email ? await db.user.findUnique({ where: { email }, include: { teacher: true } }) : null;
if (!u || !u.emailVerified || u.teacher) { console.error("Give the email of an existing, confirmed student account."); process.exit(1); }
await db.$transaction([db.user.update({ where: { id: u.id }, data: { role: "SUPER_ADMIN" } }), db.auditLog.create({ data: { action: "super_admin.grant", targetType: "User", targetId: u.id, after: { by: "command line" } } })]);
console.log("Done. That account is now a super admin."); await db.$disconnect();
