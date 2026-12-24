"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useVoiceInput } from "@/lib/useVoiceInput";
import {
  PHOTO_DEFAULT_QUESTION,
  PHOTO_MARKER,
  REVANTEX_CONCIERGE_URL,
  REVANTEX_TENANT_ID,
  toUploadPhoto,
  type AttachedPhoto,
} from "@/lib/photoSearch";

// `photo` is the thumbnail of a photo the shopper attached to that message.
type Message = { role: "user" | "assistant"; content: string; photo?: string };
type Product = { name: string; price: string; image: string; url: string };

const SUGGESTIONS = [
  "An everyday dress watch under $8k",
  "Something with a green dial",
  "A bold piece that starts conversations",
  "A first serious mechanical watch",
];

// The concierge emits root-relative paths for both images (/collection/…)
// and links (/watch/SLUG), so we allow same-origin relative paths and
// http(s) URLs but strip script-executing schemes (javascript:, data:,
// vbscript:, …) that would otherwise render as a clickable XSS vector.
//
// Photo answers come from Revantex, which holds GCT's links as full
// https://www.glasscitytimepieces.com/… addresses. Make those relative, so a
// card opens inside the site it is shown on (previews included).
function safeUrl(u: string): string {
  const v = u.trim().replace(/^https?:\/\/(?:www\.)?glasscitytimepieces\.com(?=\/)/i, "");
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  return /^https?:\/\//i.test(v) ? v : "";
}

function parseProducts(content: string): { text: string; products: Product[] } {
  const products: Product[] = [];
  let text = content.replace(/\[\[product:([^\]]*)\]\]/g, (_, body: string) => {
    const [name, price, image, url] = body.split("|").map((s) => s.trim());
    if (name)
      products.push({
        name,
        price: price ?? "",
        image: safeUrl(image ?? ""),
        url: safeUrl(url ?? ""),
      });
    return "";
  });
  text = text.replace(/\[\[product:[^\]]*$/, "").trim();
  // Replies are shown as plain text; drop markdown bold rather than print it.
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "$1");
  return { text, products };
}

export default function WatchSearch() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  // A photo chosen for the next search, not yet sent.
  const [photo, setPhoto] = useState<AttachedPhoto | null>(null);
  const [photoError, setPhotoError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  // Groups this visit's photo conversation into one transcript on Revantex.
  const conversationIdRef = useRef<string | null>(null);

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError("");
    try {
      setPhoto(await toUploadPhoto(file));
    } catch {
      setPhoto(null);
      setPhotoError("That photo couldn't be read. Try a JPEG or PNG, or a screenshot of it.");
    }
  }

  // Typed searches are answered by this site's /api/chat. A photo goes to
  // Revantex, and so does the rest of that conversation: follow-ups like
  // "anything smaller?" belong with whoever answered the photo.
  function ask(next: Message[], attached: AttachedPhoto | null): Promise<Response> {
    const history = next.map(({ role, content }) => ({ role, content }));
    const headers = { "Content-Type": "application/json" };
    if (!next.some((m) => m.photo)) {
      return fetch("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({ messages: history, search: true }),
      });
    }
    conversationIdRef.current ??= crypto.randomUUID();
    return fetch(REVANTEX_CONCIERGE_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        tenantId: REVANTEX_TENANT_ID,
        search: true,
        conversationId: conversationIdRef.current,
        messages: history,
        ...(attached ? { image: { data: attached.data, mediaType: "image/jpeg" } } : {}),
      }),
    });
  }

  async function runSearch(query: string, attached: AttachedPhoto | null = photo) {
    const text = query.trim();
    if ((!text && !attached) || loading) return;
    setInput("");
    setPhoto(null);
    setPhotoError("");
    const next: Message[] = [
      ...messages,
      attached
        ? { role: "user", content: `${PHOTO_MARKER} ${text || PHOTO_DEFAULT_QUESTION}`, photo: attached.url }
        : { role: "user", content: text },
    ];
    setMessages(next);
    setLoading(true);
    try {
      const res = await ask(next, attached);
      if (!res.ok || !res.body) throw new Error("unavailable");
      setLoading(false);
      setMessages((cur) => [...cur, { role: "assistant", content: "" }]);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setMessages((cur) => {
          const msgs = [...cur];
          const last = msgs[msgs.length - 1];
          if (last?.role === "assistant") {
            return [...msgs.slice(0, -1), { role: "assistant" as const, content: last.content + chunk }];
          }
          return msgs;
        });
        bottomRef.current?.scrollIntoView({ block: "end" });
      }
      reader.releaseLock();
    } catch {
      setLoading(false);
      setMessages((cur) => [
        ...cur,
        { role: "assistant", content: "Something went wrong — please try again in a moment." },
      ]);
    }
  }

  const { voiceState, toggle } = useVoiceInput((transcript) => {
    setInput(transcript);
    runSearch(transcript);
  });

  const started = messages.length > 0;

  return (
    <section className="mx-auto max-w-5xl px-5 py-16 sm:px-8 sm:py-20">
      <header className={started ? "mb-10" : "mb-10 pt-8 text-center"}>
        <p className="text-[11px] font-medium uppercase tracking-[0.35em] text-[var(--bronze)]">
          Conversational search
        </p>
        <h1 className="mt-4 font-[family-name:var(--font-cormorant)] text-4xl font-light leading-[1.08] tracking-tight text-[var(--foreground)] sm:text-5xl">
          Tell me what you&apos;re looking for.
        </h1>
        {!started && (
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[var(--steel)]">
            Describe the watch you want — a vibe, an occasion, a budget — and I&apos;ll pull the
            closest pieces from the collection, with a reason.
          </p>
        )}
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(input);
        }}
        className="sticky top-20 z-20"
      >
        <div className="flex items-center gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-2 shadow-lg shadow-black/40">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={voiceState === "listening" ? "Listening…" : "Search the collection…"}
            className="min-w-0 flex-1 text-ellipsis bg-transparent px-3 py-2 text-base text-[var(--foreground)] placeholder-[var(--muted)] focus:outline-none"
            autoFocus
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              choosePhoto(e.target.files?.[0]);
              e.target.value = ""; // choosing the same file again still fires
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Upload a photo of what you're looking for"
            title="Upload a photo of what you're looking for"
            className={`rounded p-2 transition-colors hover:text-[var(--foreground)] ${
              photo ? "text-[var(--bronze)]" : "text-[var(--muted)]"
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1.5 5.5A1.5 1.5 0 0 1 3 4h1.6l1-1.5h4.8l1 1.5H13a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 13 13H3a1.5 1.5 0 0 1-1.5-1.5z" />
              <circle cx="8" cy="8.5" r="2.5" />
            </svg>
          </button>
          {voiceState !== "unsupported" && (
            <button
              type="button"
              onClick={toggle}
              aria-label={voiceState === "listening" ? "Stop listening" : "Speak your search"}
              className={`rounded p-2 transition-colors ${
                voiceState === "listening"
                  ? "text-red-400 hover:text-red-300"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {voiceState === "listening" ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                  <circle cx="8" cy="8" r="4" className="animate-pulse" />
                  <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="5" y="1" width="6" height="9" rx="3" />
                  <path d="M2 7.5A6 6 0 0 0 14 7.5" />
                  <line x1="8" y1="13.5" x2="8" y2="15.5" />
                  <line x1="5.5" y1="15.5" x2="10.5" y2="15.5" />
                </svg>
              )}
            </button>
          )}
          <button
            type="submit"
            disabled={loading || (!input.trim() && !photo)}
            className="btn-bronze rounded-sm px-4 py-2.5 text-sm font-medium disabled:opacity-40 sm:px-6"
          >
            Search
          </button>
        </div>
        {photo && (
          <div className="mt-2 flex items-center gap-3 rounded-sm border border-[var(--border)] bg-[var(--surface-elevated)] p-2 shadow-lg shadow-black/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="Your photo" className="h-14 w-14 flex-none rounded-sm object-cover" />
            <p className="min-w-0 flex-1 text-sm text-[var(--steel)]">
              Photo ready. Tap Search, or add a note first — a size, a color, a budget.
            </p>
            <button
              type="button"
              onClick={() => setPhoto(null)}
              aria-label="Remove photo"
              className="rounded-sm px-2.5 py-1 text-sm text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
            >
              Remove
            </button>
          </div>
        )}
        {photoError && (
          <p role="alert" className="mt-2 text-sm text-red-300">
            {photoError}
          </p>
        )}
      </form>

      {!started && !photo && (
        <p className="mx-auto mt-5 max-w-md text-center text-sm leading-relaxed text-[var(--steel)]">
          Or{" "}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="font-medium text-[var(--bronze)] underline-offset-4 hover:underline"
          >
            upload a photo
          </button>{" "}
          of what you&apos;re looking for, and we&apos;ll check if we have it or something that looks
          similar.
        </p>
      )}

      {!started && (
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => runSearch(s, null)}
              className="rounded-sm border border-[var(--border)] px-3.5 py-1.5 text-xs text-[var(--steel)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--foreground)]"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="mt-12 space-y-10">
        {messages.map((msg, i) => {
          if (msg.role === "user") {
            const asked = msg.photo ? msg.content.slice(PHOTO_MARKER.length).trim() : msg.content;
            return (
              <div key={i} className="flex items-center gap-3 text-sm text-[var(--muted)]">
                {msg.photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={msg.photo} alt="Your photo" className="h-12 w-12 flex-none rounded-sm object-cover" />
                )}
                <p>
                  <span className="text-[var(--bronze)]">You asked:</span> {asked}
                </p>
              </div>
            );
          }
          const { text, products } = parseProducts(msg.content);
          return (
            <div key={i} className="space-y-6">
              {text && (
                <p className="max-w-2xl font-[family-name:var(--font-cormorant)] text-2xl font-light leading-snug text-[var(--foreground)]">
                  {text}
                </p>
              )}
              {products.length > 0 && (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {products.map((p, j) => {
                    const card = (
                      <>
                        {p.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.image}
                            alt={p.name}
                            className="aspect-[4/5] w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                            loading="lazy"
                          />
                        )}
                        <div className="p-5">
                          <h3 className="font-[family-name:var(--font-cormorant)] text-xl font-light leading-tight text-[var(--foreground)]">
                            {p.name}
                          </h3>
                          {p.price && (
                            <p className="mt-2 text-sm font-medium text-[var(--bronze)]">{p.price}</p>
                          )}
                          {p.url && (
                            <span className="mt-3 inline-block text-xs font-medium text-[var(--steel-bright)]">
                              View details →
                            </span>
                          )}
                        </div>
                      </>
                    );
                    return p.url ? (
                      <Link
                        key={j}
                        href={p.url}
                        className="surface-card group block overflow-hidden rounded-sm"
                      >
                        {card}
                      </Link>
                    ) : (
                      <div key={j} className="surface-card group block overflow-hidden rounded-sm">
                        {card}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {loading && <p className="animate-pulse text-sm text-[var(--muted)]">Searching the collection…</p>}
        <div ref={bottomRef} />
      </div>
    </section>
  );
}
