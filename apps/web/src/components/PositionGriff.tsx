import type { Griff, SortableList, SortableListBlock } from "../lib/use-sortable-list.tsx";
import { MoreActionsMenu } from "./MoreActionsMenu.tsx";

/**
 * Griff vorn an einer Position (#358): Ziehen verschiebt die Position, ein Klick, Enter oder Leertaste öffnet „Nach oben“
 * und „Nach unten“. Bei einem Block (Hauptposition mit Alternativen im Angebot) steht er an der ersten Zeile und
 * verschiebt alle; die übrigen Zeilen bekommen einen leeren Platz, damit die Felder bündig bleiben. An der Überschrift
 * einer Gruppe verschiebt er die Gruppe (#2259); `name` sagt, was er verschiebt („Positionen 1 bis 1a“).
 */
export function PositionGriff({
  list,
  block,
  griff,
  name,
  ganzUnten = block.index === list.blocks.length - 1,
}: {
  list: SortableList;
  block: SortableListBlock;
  griff: Griff | null;
  name: string;
  /** Nichts mehr darunter, wohin er wandern könnte; eine Gruppe steht mit ihren Positionen ganz unten (#2259) */
  ganzUnten?: boolean;
}) {
  if (!griff) return <span aria-hidden="true" />;
  return (
    <MoreActionsMenu
      label={`${name} verschieben`}
      icon="grip"
      ghost
      schwebend
      griff={griff}
      items={[
        { key: "hoch", label: "Nach oben", icon: "arrow-up", disabled: block.index === 0, onSelect: () => list.move(block.index, block.index - 1) },
        {
          key: "runter",
          label: "Nach unten",
          icon: "arrow-down",
          disabled: ganzUnten,
          onSelect: () => list.move(block.index, block.index + 1),
        },
      ]}
    />
  );
}
