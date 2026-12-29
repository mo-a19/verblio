"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <section className="band"><div className="narrow st"><h1>That didn't work</h1><p>Something went wrong on our side. Your bookings are safe.</p><div><button className="blue" onClick={reset}>Try again</button></div></div></section>;
}
