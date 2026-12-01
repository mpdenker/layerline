"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Magnetic } from "@/components/space/ui";
import { processLabel } from "@/lib/format";

type Msg = { id: string; role: string; content: string; job_id: string | null };

const SUGGESTIONS = [
  "GoPro mount for a 32mm bike handlebar",
  "walnut-look nameplate for Ross Fab Club",
  "a logo for my coffee shop called Nova Brew",
  "28mm wizard miniature",
];

const PLANETS = [
  { id: "auto", label: "Auto", tint: "#e8eef6" },
  { id: "fdm", label: "FDM", tint: "#5eead4" },
  { id: "resin", label: "Resin", tint: "#e879f9" },
  { id: "laser", label: "Laser", tint: "#f0abfc" },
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
  const reduce = useReducedMotion();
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
    const started = performance.now();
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
      const elapsed = performance.now() - started;
      if (!reduce) await wait(Math.max(0, 1700 - elapsed));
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

  const chips = useMemo(() => PLANETS, []);

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4.5rem)] max-w-3xl flex-col px-4 pb-4 sm:px-6">
      <div className="flex-1 py-8 sm:py-12">
        {empty && (
          <div className="mb-8">
            <p className="font-display text-[11px] uppercase tracking-[0.42em] text-cyan">Fabrication, on demand</p>
            <h1 className="mt-4 max-w-xl font-display text-4xl leading-[1.05] tracking-tight sm:text-6xl">
              Describe a part.
              <span className="mt-2 block bg-gradient-to-r from-cyan via-white to-fuchsia-300 bg-clip-text text-transparent">Watch it get a price.</span>
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted sm:text-base">
              Logos, keychains, stands, figurines, and functional parts. The shop picks FDM, resin, or laser and prices a real file.
            </p>
            <div className="relative mx-auto mt-8 hidden h-56 max-w-md sm:block">
              <div className="orbit-spin absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan/20" />
              <div className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_24px_#fff]" />
              <motion.div
                className="absolute inset-0"
                animate={reduce ? undefined : { rotate: 360 }}
                transition={{ repeat: Infinity, duration: 36, ease: "linear" }}
              >
                {chips.map((chip, index) => {
                  const angle = (index / chips.length) * Math.PI * 2 - Math.PI / 2;
                  const upright = -(angle * 180) / Math.PI;
                  return (
                    <div key={chip.id} className="absolute left-1/2 top-1/2" style={{ transform: `translate(-50%, -50%) rotate(${angle}rad) translateX(108px)` }}>
                      <motion.div
                        initial={{ rotate: upright }}
                        animate={reduce ? { rotate: upright } : { rotate: upright - 360 }}
                        transition={{ repeat: Infinity, duration: 36, ease: "linear" }}
                      >
                        <button
                          type="button"
                          onClick={() => setProcess(chip.id)}
                          className={`rounded-full border px-3 py-1.5 font-display text-[10px] tracking-[0.18em] ${process === chip.id ? "border-transparent text-[#04120f]" : "border-white/15 text-ink"}`}
                          style={{ background: process === chip.id ? chip.tint : "rgba(8,10,20,0.72)", boxShadow: `0 0 18px ${chip.tint}55` }}
                        >
                          {chip.label}
                        </button>
                      </motion.div>
                    </div>
                  );
                })}
              </motion.div>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              {SUGGESTIONS.map((prompt, index) => (
                <motion.button
                  key={prompt}
                  type="button"
                  onClick={() => send(prompt)}
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 + index * 0.08 }}
                  whileHover={reduce ? undefined : { y: -2, scale: 1.02 }}
                  whileTap={reduce ? undefined : { scale: 0.98 }}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-left text-sm text-ink hover:border-cyan/40 hover:bg-cyan/10"
                >
                  {prompt}
                </motion.button>
              ))}
            </div>
          </div>
        )}

        {editing && (
          <div className="hud mb-6 rounded-2xl px-4 py-3 text-sm text-muted">
            Editing this design. Say what to change — for example, “make it 40mm”.
            <span className="mt-1 block text-ink">{editing.summary}</span>
          </div>
        )}

        <ol className="space-y-4">
          {messages.map((message, index) => (
            <motion.li
              key={message.id}
              initial={reduce ? false : { opacity: 0, y: 12, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.4, delay: Math.min(index, 6) * 0.03 }}
              className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div className={`max-w-[92%] rounded-3xl px-4 py-3 text-sm leading-relaxed sm:max-w-[80%] ${message.role === "user" ? "bg-gradient-to-br from-white to-cyan/30 text-[#12141a]" : "hud text-ink"}`}>
                <p className="whitespace-pre-wrap">{message.content}</p>
                {message.job_id && message.role === "assistant" && (
                  <Link href={`/design/${message.job_id}`} className="mt-3 inline-flex rounded-full bg-cyan px-4 py-2 text-sm font-medium text-[#06221c] shadow-[0_0_24px_rgba(94,234,212,0.45)]">
                    Open 3D quote
                  </Link>
                )}
              </div>
            </motion.li>
          ))}
          {pending && <Transmission />}
        </ol>
        {error && <p className="mt-4 text-sm text-rose-300">{error}</p>}
      </div>

      <form
        className="hud sticky bottom-3 rounded-3xl p-2 sm:p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div className="mb-2 flex flex-wrap gap-1 px-1 sm:hidden">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setProcess(chip.id)}
              className={`rounded-full px-3 py-1.5 font-display text-[10px] tracking-[0.16em] ${process === chip.id ? "text-[#06221c]" : "text-muted"}`}
              style={{ background: process === chip.id ? chip.tint : "transparent", boxShadow: process === chip.id ? `0 0 16px ${chip.tint}` : undefined }}
            >
              {chip.label}
            </button>
          ))}
        </div>
        {!empty && (
          <div className="mb-2 hidden flex-wrap gap-1 px-1 sm:flex">
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setProcess(chip.id)}
                className={`rounded-full px-3 py-1.5 font-display text-[10px] tracking-[0.16em] ${process === chip.id ? "text-[#06221c]" : "text-muted hover:bg-white/5"}`}
                style={{ background: process === chip.id ? chip.tint : "transparent" }}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <label className="sr-only" htmlFor="prompt">
            Describe a part
          </label>
          <textarea
            id="prompt"
            value={text}
            rows={2}
            placeholder="A logo, a keychain, a mount, a figurine…"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            className="min-h-[3.2rem] flex-1 resize-none bg-transparent px-3 py-2 text-base text-ink outline-none placeholder:text-muted"
          />
          <Magnetic
            type="submit"
            disabled={pending || !text.trim()}
            className="mb-1 rounded-full bg-white px-4 py-2 text-sm font-medium text-[#12141a] disabled:opacity-40"
          >
            Send
          </Magnetic>
        </div>
      </form>
    </div>
  );
}

function Transmission() {
  return (
    <li className="hud hud-corners relative w-full max-w-md overflow-hidden rounded-3xl px-4 py-4">
      <p className="font-display text-[10px] tracking-[0.32em] text-cyan">TRANSMISSION</p>
      <p className="mt-2 text-sm text-ink">Assembling a mesh from the prompt…</p>
      <div className="relative mt-4 h-16 overflow-hidden rounded-xl border border-cyan/20 bg-black/40">
        <div className="scanline absolute inset-x-0 h-8" />
        <div className="absolute inset-0 flex items-center justify-center gap-3">
          {Array.from({ length: 7 }, (_, index) => (
            <motion.span
              key={index}
              className="h-1.5 w-1.5 rounded-full bg-cyan"
              animate={{ y: [6, -8, 6], opacity: [0.3, 1, 0.3] }}
              transition={{ repeat: Infinity, duration: 1.1, delay: index * 0.08 }}
            />
          ))}
        </div>
      </div>
    </li>
  );
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
