import { writeClipboardText } from "./contextCopy.js";

// A build may offer a shortcut after copying. Never infer its destination
// from page content or accept parameters, fragments or a bare origin.
export function configuredInbox(raw) {
  if (typeof raw !== "string" || !/^https:\/\/[^/?#]+\/[^/?#][^?#]*$/i.test(raw)) return null;
  const url = publicClipUrl(raw);
  return url && new URL(url).pathname !== "/" ? url : null;
}

// Only a public venue URL belongs in the shared inbox. The host checks the
// live page independently. This parser never follows the URL.
export function publicClipUrl(raw) {
  if (typeof raw !== "string" || !/^https:\/\//i.test(raw) || /[\s\\\u0000-\u001f\u007f]/u.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.port || raw.slice(8).split(/[/?#]/, 1)[0].includes("@")) return null;
    const labels = url.hostname.split(".");
    if (labels.length < 2 || url.hostname.length > 253 || !labels.every(
      label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return null;
    if (!/^[a-z]{2,63}$/.test(labels.at(-1)) ||
        /\.(?:local|localhost|lan|home|internal|intranet|private|corp|localdomain|invalid|example|test|onion|arpa)$/.test(url.hostname)) return null;
    const path = decodeURIComponent(url.pathname).normalize("NFKC");
    if (/[\u0000-\u001f\u007f\\?#@;=]|%[\da-f]{2}/i.test(path) ||
        /(?:^|[\/_.-])(?:login|logout|sign-?in|auth|oauth2?|accounts?|profile|checkout|password|reset|tokens?|sessions?|jsessionid|sid|invites?|wallet|private|confirmations?|orders?|my-bookings|magic-link)(?:$|[\/_.-])/i.test(path) ||
        /[a-z0-9_-]{64,}|\/[a-z0-9_]{40,}(?:\/|$)/i.test(path)) return null;
    url.search = "";
    url.hash = "";
    return url.href.length <= 1200 ? url.href : null;
  } catch {
    return null;
  }
}

export function clipText(value, limit) {
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ").trim();
  return text.slice(0, limit).replace(/[\ud800-\udbff]$/, "").trimEnd();
}

export function clipSource(observation) {
  const url = publicClipUrl(observation.url);
  const stamp = observation.document;
  const time = new Date(observation.collected_at_ms);
  if (!url || !stamp?.runtime_id || !stamp.document_id || !Number.isSafeInteger(stamp.revision) ||
      !Number.isSafeInteger(observation.collected_at_ms) || observation.collected_at_ms <= 0 ||
      !Number.isFinite(time.getTime())) return null;
  const title = clipText(observation.title || "", 150);
  return {
    schema: "getaway.clip.v1",
    title: title && !/https?:\/\/|@/i.test(title) ? title : new URL(url).hostname,
    url, excerpt: "", checkedAt: time.toISOString(),
  };
}

export function sameEvidence(previous, next) {
  const a = previous.document, b = next?.document;
  return Boolean(a && b && a.runtime_id === b.runtime_id && a.document_id === b.document_id &&
    a.revision === b.revision && previous.url === next.url && previous.title === next.title &&
    previous.text === next.text);
}

// WebKit expects write() during the click. Defer its payload until the
// current document and tab have both passed the asynchronous freshness check.
export async function copyReviewedClip(clip, isCurrent, doc = document) {
  const view = doc.defaultView;
  const checked = async () => {
    if (!await isCurrent()) throw new Error("Stale clip");
    return JSON.stringify(clip);
  };
  if (view?.ClipboardItem && view.navigator.clipboard?.write) {
    const payload = checked().then(text => new view.Blob([text], { type: "text/plain" }));
    // Handle both sides even if WebKit rejects the clipboard request immediately.
    const write = async () => view.navigator.clipboard.write([new view.ClipboardItem({ "text/plain": payload })]);
    await Promise.all([payload, write()]);
  } else {
    await writeClipboardText(await checked(), doc);
  }
}
