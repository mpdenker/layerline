"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { processLabel } from "@/lib/format";

type Msg = { id: string; role: string; content: string; job_id: string | null };

const SUGGESTIONS = [
  "GoPro mount for a 32mm bike handlebar",
  "walnut-look nameplate for Ross Fab Club",
  "28mm wizard miniature",
];

export function ChatApp({
  initialMessages,
  conversationId,
  editJob,
}: {
  initialMessages: Msg[];
  conversationId: string | null;
  editJob: { id: string; summary: string } | null;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [conversation, setConversation] = useState(conversationId);
  const [text, setText] = useState("");
  const [process, setProcess] = useState<string>("auto");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = editJob;

  const empty = messages.length === 0 && !editing;

  async function send(nextText?: string) {
    const message = (nextText ?? text).trim();
    if (!message || pending) return;
    setText("");
    setError(null);
    setPending(true);
    const optimistic: Msg = { id: `local-${Date.now()}`, role: "user", content: message, job_id: null };
    setMessages((current) => [...current, optimistic]);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message,
          process_override: process === "auto" ? null : process,
          conversation_id: conversation,
          job_id: editing?.id,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "The shop couldn't take that.");
        return;
      }
      setConversation(data.conversation_id);
      setMessages(data.messages);
      if (editing) router.replace("/");
      router.refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setPending(false);
    }
  }

  const chips = useMemo(() => ["auto", "fdm", "resin", "laser"], []);

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4.5rem)] max-w-3xl flex-col px-4 pb-4 sm:px-6">
      <div className="flex-1 py-8 sm:py-12">
        {empty && (
          <div className="rise mb-10">
            <p className="text-xs uppercase tracking-[0.28em] text-cyan">Fabrication, on demand</p>
            <h1 className="mt-3 max-w-xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              Describe a part.
              <span className="block text-muted">Watch it get a price.</span>
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted sm:text-base">
              FDM for functional parts, resin for fine detail, laser for anything flat. Tell the shop what you need in plain English.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {SUGGESTIONS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => send(prompt)}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-left text-sm text-ink transition hover:border-cyan/40 hover:bg-cyan/10"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {editing && (
          <div className="glass rise mb-6 rounded-2xl px-4 py-3 text-sm text-muted">
            Editing this design. Say what to change — for example, “make it 40mm”.
            <span className="mt-1 block text-ink">{editing.summary}</span>
          </div>
        )}

        <ol className="space-y-4">
          {messages.map((message) => (
            <li key={message.id} className={`rise flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[92%] rounded-3xl px-4 py-3 text-sm leading-relaxed sm:max-w-[80%] ${message.role === "user" ? "bg-white text-[#12141a]" : "glass text-ink"}`}>
                <p className="whitespace-pre-wrap">{message.content}</p>
                {message.job_id && message.role === "assistant" && (
                  <Link href={`/design/${message.job_id}`} className="mt-3 inline-flex rounded-full bg-cyan px-4 py-2 text-sm font-medium text-[#06221c]">
                    Open 3D quote
                  </Link>
                )}
              </div>
            </li>
          ))}
          {pending && (
            <li className="glass w-fit rounded-3xl px-4 py-3 text-sm text-muted">Reading the bench notes…</li>
          )}
        </ol>
        {error && <p className="mt-4 text-sm text-rose-300">{error}</p>}
      </div>

      <form
        className="glass sticky bottom-3 rounded-3xl p-2 sm:p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div className="mb-2 flex flex-wrap gap-1 px-1">
          {chips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setProcess(chip)}
              className={`rounded-full px-3 py-1.5 text-xs uppercase tracking-[0.16em] ${process === chip ? "bg-cyan text-[#06221c]" : "text-muted hover:bg-white/5"}`}
            >
              {processLabel(chip === "auto" ? null : chip) === "Auto" ? "Auto" : processLabel(chip)}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <label className="sr-only" htmlFor="prompt">
            Describe a part
          </label>
          <textarea
            id="prompt"
            value={text}
            rows={2}
            placeholder="A mount, a nameplate, a miniature…"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            className="min-h-[3.2rem] flex-1 resize-none bg-transparent px-3 py-2 text-base text-ink outline-none placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={pending || !text.trim()}
            className="mb-1 rounded-full bg-white px-4 py-2 text-sm font-medium text-[#12141a] disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
