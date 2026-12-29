import Link from "next/link";
export default function NotFound() {
  return <section className="band"><div className="narrow st"><h1>We can't find that page</h1><p>It may have moved, or you may not have access to it.</p><div><Link className="btn blue" href="/">Go to the home page</Link></div></div></section>;
}
