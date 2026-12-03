import { groupNumber } from "@haben/core";
import type { ReactNode } from "react";
import {
  einheitenAus,
  type GliederungsStand,
  gruppenLagen,
  linesAusZeilen,
  setztBlockFort,
  verschiebeZeilen,
  type Zeile,
  zeilenAus,
} from "../lib/positionszeilen.ts";
import { SortableBlock, SortableList, type SortableListBlock, useSortableList } from "../lib/use-sortable-list.tsx";
import { LineHeading, LineSubtotal } from "./LineLayout.tsx";
import { PositionGriff } from "./PositionGriff.tsx";

/*
 * Positionen mit Gruppen (#2259), für Rechnung, Angebot und wiederkehrende Rechnung: Überschrift und Zwischensumme
 * stehen als eigene Zeilen (lib/positionszeilen.ts). Der Griff an der Überschrift verschiebt die ganze Gruppe, der an
 * einer Position nur sie; die Zwischensumme bleibt das Ende ihrer Gruppe.
 */

type Position = GliederungsStand & { key: number };

export function PositionsZeilen<L extends Position>(props: {
  lines: L[];
  setLines: (update: (prev: L[]) => L[]) => void;
  /** Nummern wie auf dem Blatt (1, 2.1, im Angebot 2.1a), für Griff und Zeile */
  nummern: readonly string[];
  /** Gegliedert nummeriert: die Nummer der Gruppe vor ihrer Überschrift */
  grouped: boolean;
  /** Zwischensumme je Position wie auf dem Blatt; NaN, solange eine Position davor unvollständig ist */
  subtotals: (number | null)[];
  /** Position i gehört zum Block davor (im Angebot Alternativen unter ihrer Hauptposition) */
  continuesLine?: (lines: L[], index: number) => boolean;
  updateHeading: (key: number, heading: string) => void;
  /** Eine Position, `griff` vorn in der Zeile */
  renderLine: (line: L, index: number, griff: ReactNode) => ReactNode;
  /** Unter einem Block, der mit Position `index` beginnt (im Angebot „Alternative hinzufügen“) */
  unterBlock?: (index: number) => ReactNode;
}) {
  const { lines, setLines, grouped, nummern } = props;
  const zeilen = zeilenAus(lines);
  const sortierung = useSortableList({
    items: zeilen,
    keyOf: (zeile) => `${zeile.art}-${lines[zeile.line]!.key}`,
    setItems: (update) => setLines((prev) => linesAusZeilen(prev, update(zeilenAus(prev))) ?? prev),
    continuesBlock: (list, i) => setztBlockFort(list, i, (line) => props.continuesLine?.(lines, line) ?? false),
    // Was die Gliederung bräche (eine Gruppe ohne Position), bleibt, wie es war
    verschieben: (list, blocks, from, to) => {
      const next = verschiebeZeilen(list, blocks, from, to);
      return linesAusZeilen(lines, next) ? next : list;
    },
    ansageNach: ansage,
    // Am Griff der Überschrift wandert die ganze Gruppe schon beim Ziehen sichtbar mit
    einheiten: (list, blocks) => einheitenAus(list, blocks).einheiten,
  });
  // Mit nur einem Block aus Positionen (im Angebot auch Hauptposition mit Alternativen) gibt es nichts zu verschieben, auch
  // wenn Überschrift und Zwischensumme eigene Zeilen sind
  const mitGriff = lines.filter((_, i) => i === 0 || !props.continuesLine?.(lines, i)).length > 1;
  // Einheit je Block, damit „Nach unten“ an der letzten Gruppe gesperrt ist
  const { einheiten, einheitVon } = einheitenAus(zeilen, sortierung.blocks);
  // Rahmen um jede Gruppe, von der Überschrift bis zur Zwischensumme (#2343)
  const lagen = gruppenLagen(zeilen, sortierung.blocks);
  return (
    <SortableList list={sortierung}>
      {sortierung.blocks.map((block) => (
        <SortableBlock key={block.id} list={sortierung} block={block} className={lagen[block.index] ? `gruppe gruppe-${lagen[block.index]}` : undefined}>
          {(griff) => [
            ...zeilen.slice(block.start, block.start + block.length).map((zeile, i) => {
              const line = lines[zeile.line]!;
              const griffKnopf =
                // Kein Griff an der Zwischensumme und an einer Überschrift ohne Text, die noch keine Gruppe ist
                mitGriff && zeile.art !== "zwischensumme" && !zeile.leer ? (
                  <PositionGriff
                    list={sortierung}
                    block={block}
                    griff={i === 0 ? griff : null}
                    name={griffName(zeilen, block, lines, nummern)}
                    ganzUnten={zeile.art === "ueberschrift" ? einheitVon[block.index] === einheiten.length - 1 : undefined}
                  />
                ) : null;
              if (zeile.art === "ueberschrift") {
                const nummer = grouped && !zeile.leer ? groupNumber(nummern[zeile.line]!) : null;
                return (
                  <div key={`u${line.key}`} className="line-row line-group-head">
                    {/* Ohne Griff bleibt sein Platz frei, damit das Feld bündig mit den Positionen steht */}
                    {griffKnopf ?? (mitGriff && <span className="griff-platz" aria-hidden="true" />)}
                    {grouped && <span className="line-number">{nummer}</span>}
                    <LineHeading nummer={nummern[zeile.line]!} value={line.heading ?? ""} onChange={(heading) => props.updateHeading(line.key, heading)} />
                  </div>
                );
              }
              if (zeile.art === "zwischensumme") {
                return (
                  <div key={`z${line.key}`} className="line-row line-subtotal-row">
                    <LineSubtotal amount={props.subtotals[zeile.line] ?? null} />
                  </div>
                );
              }
              return props.renderLine(line, zeile.line, griffKnopf);
            }),
            zeilen[block.start]!.art === "position" && props.unterBlock?.(zeilen[block.start]!.line),
          ]}
        </SortableBlock>
      ))}
    </SortableList>
  );
}

/** Name des Griffs: „Gruppe „Website““ an der Überschrift, sonst die Positionen des Blocks */
function griffName(zeilen: Zeile[], block: SortableListBlock, lines: readonly GliederungsStand[], nummern: readonly string[]): string {
  const erste = zeilen[block.start]!;
  if (erste.art === "ueberschrift") {
    const text = lines[erste.line]!.heading?.trim();
    return text ? `Gruppe „${text}“` : "Gruppe";
  }
  const letzte = zeilen[block.start + block.length - 1]!;
  return block.length > 1 ? `Positionen ${nummern[erste.line]} bis ${nummern[letzte.line]}` : `Position ${nummern[erste.line]}`;
}

/** Satz für Screenreader: wo die Position oder Gruppe jetzt steht, gezählt in Positionen */
function ansage(next: Zeile[], moved: Zeile, length: number): string {
  const anzahl = next.filter((z) => z.art === "position").length;
  const start = next.indexOf(moved);
  const von = next.slice(0, start).filter((z) => z.art === "position").length + 1;
  if (moved.art === "ueberschrift") return `Gruppe verschoben, beginnt jetzt bei Position ${von} von ${anzahl}`;
  // Eine Zwischensumme im Block (Hauptposition, Zwischensumme, Alternative) zählt nicht als Position
  const positionen = next.slice(start, start + length).filter((z) => z.art === "position").length;
  return positionen > 1 ? `Verschoben, jetzt Position ${von} bis ${von + positionen - 1} von ${anzahl}` : `Verschoben, jetzt Position ${von} von ${anzahl}`;
}
