"use client";

import { useEffect } from "react";
import { TAWK_WIDGET } from "@/site";

type Tawk = { maximize?: () => void; customStyle?: object };
declare global { interface Window { Tawk_API?: Tawk; Tawk_LoadStart?: Date } }

/** Loads the tawk.to chat bubble once (only if a widget is set in site.ts). */
export function LiveChat() {
  useEffect(() => {
    if (!TAWK_WIDGET || document.getElementById("tawk-script")) return;
    window.Tawk_API = window.Tawk_API || {};
    window.Tawk_LoadStart = new Date();
    const s = document.createElement("script");
    s.id = "tawk-script";
    s.async = true;
    s.src = `https://embed.tawk.to/${TAWK_WIDGET}`;
    s.charset = "UTF-8";
    s.setAttribute("crossorigin", "*");
    document.body.appendChild(s);
  }, []);
  return null;
}

/** A button that opens the chat. Hidden when no chat is set up. */
export function ChatButton({ className, children }: { className: string; children: React.ReactNode }) {
  if (!TAWK_WIDGET) return null;
  return (
    <button type="button" className={className} onClick={() => window.Tawk_API?.maximize?.()}>
      {children}
    </button>
  );
}
