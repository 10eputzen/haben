import { useEffect, useRef, useState, type HTMLAttributes, type RefObject, type TableHTMLAttributes } from "react";

/** true, solange das Element breiter ist als sein Platz und deshalb waagrecht scrollt */
function useScrolls(ref: RefObject<HTMLElement | null>): boolean {
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const check = () => setScrolls(element.scrollWidth > element.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return scrolls;
}

/**
 * Tabelle, die am Handy in der Karte waagrecht scrollt (.report-table unter 720 px). Ist sie breiter
 * als ihr Platz, nimmt sie den Tastaturfokus an, damit sich der Rest mit den Pfeiltasten erreichen
 * lässt (WCAG 2.1.1); passt sie, bleibt sie aus der Tab-Reihenfolge.
 */
export function ScrollTable(props: TableHTMLAttributes<HTMLTableElement>) {
  const ref = useRef<HTMLTableElement>(null);
  const scrolls = useScrolls(ref);
  return <table ref={ref} tabIndex={scrolls ? 0 : undefined} {...props} />;
}

/**
 * Waagrecht scrollender Rahmen um eine Tabelle (.table-scroll) mit demselben Fokusverhalten wie
 * ScrollTable, dazu als benannter Bereich; nötig für Tabellen, die nicht selbst scrollen (.data-table im Archiv). Die
 * Tabelle darin scrollt nie selbst (styles.css), sonst bliebe der Rahmen ohne Überlauf und ohne Fokus.
 */
export function ScrollBox({ label, ...props }: HTMLAttributes<HTMLDivElement> & { label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrolls = useScrolls(ref);
  return (
    // biome-ignore lint/plugin: das ist der Rahmen, den die Regel verlangt
    <div
      ref={ref}
      className="table-scroll"
      tabIndex={scrolls ? 0 : undefined}
      role={scrolls ? "region" : undefined}
      aria-label={scrolls ? label : undefined}
      {...props}
    />
  );
}
