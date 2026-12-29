"use client";
import { useState } from "react";
type Q = { q: string; options: string[]; answer: number };
/** Builds a short multiple-choice quiz. The result travels in one hidden field and is checked on the server. */
export function QuizEditor({ initial }: { initial: Q[] }) {
  const [list, setList] = useState(initial), set = (i: number, q: Partial<Q>) => setList(list.map((x, n) => (n === i ? { ...x, ...q } : x)));
  return <div className="st"><input type="hidden" name="quiz" value={JSON.stringify(list)} />
    {list.map((x, i) => <fieldset key={i} className="c-q"><legend className="b">Question {i + 1}</legend><label>Question<input value={x.q} maxLength={300} onChange={(e) => set(i, { q: e.target.value })} /></label>
      <p className="sm mut">Mark the right answer.</p>{x.options.map((o, n) => <div key={n} className="c-opt"><input type="radio" name={`right-${i}`} checked={x.answer === n} aria-label={`Answer ${n + 1} is right`} onChange={() => set(i, { answer: n })} /><input value={o} maxLength={200} aria-label={`Answer ${n + 1}`} onChange={(e) => set(i, { options: x.options.map((y, m) => (m === n ? e.target.value : y)) })} /></div>)}
      <div className="row">{x.options.length < 4 && <button type="button" onClick={() => set(i, { options: [...x.options, ""] })}>Add answer</button>}{x.options.length > 2 && <button type="button" onClick={() => set(i, { options: x.options.slice(0, -1), answer: Math.min(x.answer, x.options.length - 2) })}>Remove last answer</button>}<button type="button" className="text" onClick={() => setList(list.filter((_, n) => n !== i))}>Remove question</button></div></fieldset>)}
    {list.length < 20 && <div><button type="button" onClick={() => setList([...list, { q: "", options: ["", ""], answer: 0 }])}>Add a question</button></div>}</div>;
}