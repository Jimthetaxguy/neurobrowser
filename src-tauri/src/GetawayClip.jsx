import { useEffect, useRef, useState } from "react";
import { clipSource, clipText, copyReviewedClip } from "./getawayClip.js";

export function GetawayClip({ observation, isCurrent, onOpenInbox, startOpen }) {
  const source = clipSource(observation);
  const [draft, setDraft] = useState(startOpen ? source : null);
  const form = useRef(null);
  const controls = useRef(null);
  const reviewing = Boolean(draft);
  const [status, setStatus] = useState("");
  const [selection, setSelection] = useState("");
  const inFlight = useRef(false);
  useEffect(() => () => { inFlight.current = false; }, []);
  useEffect(() => {
    if (reviewing) form.current?.scrollIntoView?.({ block: "start" });
  }, [reviewing]);
  useEffect(() => {
    if (status && status !== "checking") controls.current?.scrollIntoView?.({ block: "nearest" });
  }, [status]);
  if (!source) {
    return <p className="evidence-limit">Save to Getaway needs a public HTTPS page. Private and session links are excluded.</p>;
  }
  if (!draft) {
    return <button type="button" className="btn getaway-save" onClick={() => setDraft(source)}>
      Save to Getaway
    </button>;
  }

  const locked = status === "checking" || status === "stale";
  function edit(field, value) {
    setDraft({ ...draft, [field]: value });
    setStatus("");
  }
  async function copy(event) {
    event.preventDefault();
    if (locked || !clipText(draft.title, 150) || inFlight.current) return;
    inFlight.current = true;
    setStatus("checking");
    let fresh = false;
    try {
      await copyReviewedClip({
        ...source, title: clipText(draft.title, 150), excerpt: clipText(draft.excerpt, 500),
      }, async () => {
        fresh = await isCurrent() && inFlight.current;
        return fresh;
      });
      setStatus("copied");
    } catch {
      setStatus(fresh ? "failed" : "stale");
    } finally {
      inFlight.current = false;
    }
  }

  return <form ref={form} className="getaway-clip" aria-label="Review Getaway idea" onSubmit={copy}>
    <strong>Save to Getaway</strong>
    <p>Review what goes on your clipboard. Keep private details out of the shared inbox.</p>
    <label>Place or idea
      <input value={draft.title} required maxLength={150} disabled={locked} autoComplete="off"
        onChange={event => edit("title", event.target.value)} />
    </label>
    <div>
      <p className="getaway-source" dir="ltr">{source.url}</p>
      <time dateTime={source.checkedAt}>Checked {new Date(source.checkedAt).toLocaleString()}</time>
    </div>
    {observation.text && <details>
      <summary>Choose a passage from this page</summary>
      <textarea readOnly aria-label="Page text for selection" rows={5} value={observation.text}
        onSelect={({ currentTarget: field }) => {
          setSelection(clipText(field.value.slice(field.selectionStart, field.selectionEnd), 500));
        }} />
      <button type="button" className="btn btn-secondary" disabled={locked || !selection} onClick={event => {
        edit("excerpt", selection);
        event.currentTarget.closest("details").open = false;
      }}>Use selection</button>
    </details>}
    <label>Excerpt or note (optional)
      <textarea rows={3} maxLength={500} disabled={locked} value={draft.excerpt}
        onChange={event => edit("excerpt", event.target.value)} />
    </label>
    <span className="getaway-count">{draft.excerpt.length} / 500</span>
    {status === "stale" && <p role="alert">Couldn’t verify this page. Refresh evidence and review the idea again.</p>}
    {status === "failed" && <p role="alert">Couldn’t copy the idea. Check clipboard access and try again.</p>}
    {status === "copied" && <p role="status">Copied. Sign in to Getaway and paste the idea into your shared inbox for review.</p>}
    <div ref={controls} className="getaway-controls">
      {status === "copied" && onOpenInbox
        ? <button type="button" className="btn" onClick={onOpenInbox}>Open shared inbox ↗</button>
        : <button type="submit" className="btn" disabled={locked || !clipText(draft.title, 150)}>
          {status === "checking" ? "Checking…" : "Copy idea"}
        </button>}
      <button type="button" className="btn btn-secondary" disabled={status === "checking"} onClick={() => {
        setDraft(null); setSelection(""); setStatus("");
      }}>{status === "copied" ? "Done" : "Cancel"}</button>
    </div>
  </form>;
}
