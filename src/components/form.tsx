"use client";
import { startTransition, useActionState } from "react";
import type { State } from "@/lib/action";
type Action = (prev: State, data: FormData) => Promise<State>;
/** A form that keeps what was typed if something goes wrong, and always shows the result. */
export function Form({ action, submit, tone = "blue", children, className = "form", confirm, extra }: { action: Action; submit?: string; tone?: string; children?: React.ReactNode; className?: string; confirm?: string; extra?: React.ReactNode }) {
  const [state, dispatch, pending] = useActionState(action, {});
  return (
    <form className={className} onSubmit={(e) => {
      e.preventDefault();
      if (confirm && !window.confirm(confirm)) return;
      const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
      startTransition(() => dispatch(data));
    }}>
      {children}
      {state.error && <p className="err" role="alert">{state.error}</p>}
      {state.ok && !pending && <p className="ok" role="status">{state.ok}</p>}
      <div className="row">{submit && <button className={tone} disabled={pending}>{pending ? "Working…" : submit}</button>}{extra}</div>
    </form>
  );
}
