import { reportAction } from "@/app/actions/parent";
import { Form } from "./form";
export const Report = ({ id }: { id: string }) => <details><summary className="b" style={{ cursor: "pointer", padding: "10px 0" }}>Report a problem</summary><div className="st" style={{ paddingTop: 10 }}><Form action={reportAction.bind(null, id)} submit="Send report" tone=""><label>What happened?<textarea name="body" minLength={10} maxLength={3000} required /></label></Form><p className="sm mut">Only our team reads this. If someone is in danger now, call your local emergency number first.</p></div></details>;
