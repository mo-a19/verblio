import { Tabs } from "@/components/tabs";
import { requireUser } from "@/lib/session";
export default async function L({ children }: { children: React.ReactNode }) { await requireUser("STUDENT"); return <section className="band" style={{ paddingTop: 24 }}><div className="in"><Tabs items={[["/learn", "Dashboard"], ["/learn/lessons", "Lessons"], ["/learn/courses", "Courses"], ["/learn/progress", "Progress"], ["/learn/wallet", "Credit"], ["/learn/favourites", "Saved teachers"], ["/learn/calendar", "Busy times"]]} />{children}</div></section>; }
