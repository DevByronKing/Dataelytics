import React, { useState, useRef, useEffect } from 'react';

interface HelpIconProps {
  text: string;
}

export function HelpIcon({ text }: HelpIconProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [open]);

  return (
    <div ref={ref} className="group relative inline-flex ml-1.5 items-center justify-center align-middle">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold cursor-help transition-colors shrink-0"
        style={{
          background: open ? 'var(--color-elis-teal)' : 'var(--color-surface-3)',
          color: open ? '#ffffff' : 'var(--color-text-muted)',
        }}
        aria-label="Ajuda contextual"
      >
        ?
      </button>
      <div
        className={`fixed inset-x-4 bottom-6 sm:inset-auto sm:absolute sm:bottom-full sm:mb-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-60 p-3 rounded-xl shadow-2xl transition-all z-[120] text-xs text-left sm:text-center font-normal tracking-normal leading-relaxed ${
          open
            ? 'opacity-100 visible pointer-events-auto'
            : 'opacity-0 invisible pointer-events-none group-hover:opacity-100 group-hover:visible'
        }`}
        style={{
          background: 'var(--color-surface-1)',
          color: 'var(--color-text-secondary)',
          border: '1px solid rgba(0, 155, 152, 0.35)',
        }}
      >
        {text}
        <div
          className="hidden sm:block absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent"
          style={{ borderTopColor: 'rgba(0, 155, 152, 0.35)' }}
        />
        <div
          className="hidden sm:block absolute top-full left-1/2 -translate-x-1/2 border-[3px] border-transparent mt-[-1px]"
          style={{ borderTopColor: 'var(--color-surface-1)' }}
        />
      </div>
    </div>
  );
}
