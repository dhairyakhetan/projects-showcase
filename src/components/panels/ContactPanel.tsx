"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import ArrowUpRight from "@/components/ArrowUpRight";
import { Reveal } from "@/components/Reveal";
import Eyebrow from "@/components/Eyebrow";
import { contact } from "@/lib/content";

/**
 * Opens a WhatsApp chat with me, the message already typed, rather than
 * pretending to deliver it. There's no backend here, and a form that prints
 * "delivered" without sending anything is worse than no form — so the success
 * state says exactly what happened: the chat opened, and they still have to hit
 * send. The number is never shown; it's only in the link.
 */
function Composer() {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [missing, setMissing] = useState(false);
  const [opened, setOpened] = useState(false);

  function send(event?: FormEvent) {
    event?.preventDefault();

    if (!name.trim() || !message.trim()) {
      setMissing(true);
      return;
    }

    const text = encodeURIComponent(`Hi, I'm ${name.trim()}.\n\n${message.trim()}`);
    const url = `https://wa.me/${contact.whatsapp}?text=${text}`;

    // A new tab keeps the page here; on a phone wa.me hands straight to the app.
    // If a popup blocker stops the tab, go in this one instead.
    const tab = window.open(url, "_blank");
    if (tab) tab.opener = null;
    else window.location.href = url;
    setOpened(true);
  }

  // ⌘/Ctrl+Enter sends from the message box, like most chat inputs.
  function onMessageKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) send();
  }

  const field =
    "w-full border border-line bg-bg px-3 text-[13px] text-ink outline-none transition-colors focus:border-dim";

  return (
    <div className="panel">
      <div className="panel-bar">
        <span>send me a message</span>
      </div>

      {opened ? (
        <div role="status" className="panel-enter flex flex-col gap-3 px-6 py-8 text-[13px] leading-[1.75]">
          <p>
            packing your message<span className="text-accent"> ...... done</span>
          </p>
          <p>
            opening WhatsApp<span className="text-accent"> .......... done</span>
          </p>
          <p className="mt-2 font-display text-[clamp(1.75rem,4vw,2.25rem)] leading-[1.05]">
            Thanks, {name.trim()}. <span className="italic text-accent">Hit send there.</span>
          </p>
          <p className="text-xs text-dim">
            Nothing opened? Write to{" "}
            <a href={`mailto:${contact.email}`} className="text-ink underline underline-offset-4">
              {contact.email}
            </a>{" "}
            directly.
          </p>
          <button
            type="button"
            onClick={() => setOpened(false)}
            data-cursor-label="edit"
            className="btn btn-ghost btn-sm mt-2 self-start"
          >
            edit message
          </button>
        </div>
      ) : (
        <form onSubmit={send} noValidate className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-2">
            <label htmlFor="f-name" className="text-[11px] text-dim">
              your name
            </label>
            <input
              id="f-name"
              value={name}
              onChange={event => {
                setName(event.target.value);
                setMissing(false);
              }}
              autoComplete="name"
              className={`${field} h-11`}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="f-msg" className="text-[11px] text-dim">
              message
            </label>
            <textarea
              id="f-msg"
              value={message}
              onChange={event => {
                setMessage(event.target.value);
                setMissing(false);
              }}
              onKeyDown={onMessageKey}
              rows={5}
              className={`${field} resize-none py-3 leading-[1.75]`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <span role="status" className="text-[11px] text-err">
              {missing ? "Add your name and a message first." : null}
            </span>
            <button type="submit" data-cursor-label="send" className="btn btn-primary">
              send on WhatsApp <span aria-hidden>↵</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function ContactPanel() {
  const [copied, setCopied] = useState(false);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(contact.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Blocked clipboard — the address is on screen in full anyway.
    }
  }

  const row =
    "row-link flex justify-between border-b border-rule px-3 py-4 text-left text-[13px]";

  return (
    <section
      aria-label="Contact"
      className="grid min-h-[calc(100svh-var(--header-h)-var(--status-h)-7rem)] items-center gap-12 xl:grid-cols-[minmax(0,1fr)_520px] xl:gap-16"
    >
      <div className="flex flex-col gap-6">
        <Reveal>
          <Eyebrow id="contact" />
        </Reveal>

        <Reveal delay={80}>
          <h1 className="page-title">
            Let&apos;s <span className="italic text-accent">talk.</span>
          </h1>
        </Reveal>

        <Reveal delay={140}>
          <p className="body-copy max-w-[48ch] !text-dim">{contact.intro}</p>
        </Reveal>

        <Reveal delay={200}>
          {/* Each row says what the platform is for. The handle is my name on
              every one of them, which the page already establishes. */}
          <ul className="max-w-[560px] border-t border-rule">
            <li>
              <button
                type="button"
                onClick={copyEmail}
                data-cursor-label={copied ? "copied" : "copy"}
                className={`${row} w-full items-center gap-6`}
              >
                <span className="shrink-0 text-dim">email</span>
                <span className="min-w-0 truncate text-xs">
                  {copied ? <span className="text-accent">copied ✓</span> : contact.email}
                </span>
              </button>
            </li>
            {contact.links.map(link => (
              <li key={link.label}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-cursor-label="open"
                  className={`${row} flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-6`}
                >
                  <span className="shrink-0 text-dim">{link.label}</span>
                  <span className="flex min-w-0 items-center gap-2 text-xs sm:text-right">
                    <span className="min-w-0">{link.note}</span>
                    <ArrowUpRight className="nudge shrink-0 text-dim" />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>

      <Reveal delay={220}>
        <Composer />
      </Reveal>
    </section>
  );
}
