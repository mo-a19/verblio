import { Tabs } from "@/components/tabs";
import { requireTeacher } from "@/lib/session";
export default async function L({ children }: { children: React.ReactNode }) { await requireTeacher(); return <section className="band" style={{ paddingTop: 24 }}><div className="in"><Tabs items={[["/teach", "Dashboard"], ["/teach/lessons", "Lessons"], ["/teach/students", "Students"], ["/teach/courses", "Courses"], ["/teach/earnings", "Earnings"], ["/teach/availability", "My hours"], ["/teach/profile", "Profile and prices"]]} />{children}</div></section>; }
