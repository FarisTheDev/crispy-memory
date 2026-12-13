"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function SectionRail({
  index,
  label,
  title,
  action,
  children,
}: {
  index: string;
  label: string;
  title?: string;
  action?: { href: string; text: string };
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  const nudge = (dir: 1 | -1) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.min(el.clientWidth * 0.8, 740), behavior: "smooth" });
  };

  return (
    <section className="pt-2">
      <header className="mb-5 px-5 sm:px-8">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="font-mono text-[11px] tabular text-accent">{index}</span>
              <span className="micro">{label}</span>
            </div>
            {title && <h2 className="mt-2 text-[26px] font-semibold tracking-[-0.03em] text-bright sm:text-[30px]">{title}</h2>}
          </div>

          <div className="flex items-center gap-1.5">
            {action && (
              <Link
                href={action.href}
                className="hidden text-[12.5px] text-dim transition-colors hover:text-bright sm:block"
              >
                {action.text}
              </Link>
            )}
            <button
              onClick={() => nudge(-1)}
              aria-label="Scroll left"
              className="brand-surface flex h-9 w-9 items-center justify-center rounded-full text-dimmer transition-colors hover:text-bright"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              onClick={() => nudge(1)}
              aria-label="Scroll right"
              className="brand-surface flex h-9 w-9 items-center justify-center rounded-full text-dimmer transition-colors hover:text-bright"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
        <div className="soft-divider mt-4" />
      </header>

      <div ref={scroller} className="rail flex gap-4 overflow-x-auto px-5 pb-2 sm:px-8">
        {children}
      </div>
    </section>
  );
}
