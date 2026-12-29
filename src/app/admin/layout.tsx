import { Tabs } from "@/components/tabs";
import { requireUser } from "@/lib/session";
export default async function L({ children }: { children: React.ReactNode }) {
  const u = await requireUser("ADMIN", "SUPER_ADMIN"), items: [string, string][] = [["/admin", "Overview"], ["/admin/teachers", "Teachers"], ["/admin/courses", "Courses"], ["/admin/bookings", "Bookings"], ["/admin/payments", "Payments"], ["/admin/competitions", "Competitions"], ["/admin/people", "People"], ["/admin/safety", "Child safety"], ["/admin/reviews", "Reviews"], ["/admin/messages", "Messages"], ...(u.role === "SUPER_ADMIN" ? ([["/admin/settings", "Settings"], ["/admin/audit", "Audit log"]] as [string, string][]) : [])];
  return <section className="band" style={{ paddingTop: 24 }}><div className="in"><Tabs items={items} />{children}</div></section>;
}
