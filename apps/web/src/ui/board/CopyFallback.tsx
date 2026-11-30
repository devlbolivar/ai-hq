import { useEffect, useRef } from 'react';
import { INPUT } from '../brandKit/styles';

/** The browser refused the clipboard: the text selected, to copy by hand (spec edge case). */
export function CopyFallback({ text }: { text: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    box.current?.focus();
    box.current?.select();
  }, [text]);
  return (
    <div className="mt-2">
      <p className="text-xs text-amber-300">No se pudo copiar automáticamente: cópialo a mano</p>
      <textarea
        ref={box}
        readOnly
        aria-label="Contenido para copiar"
        rows={6}
        className={INPUT}
        value={text}
      />
    </div>
  );
}
