import type { Griff, SortableList, SortableListBlock } from "../lib/use-sortable-list.tsx";
import { MoreActionsMenu } from "./MoreActionsMenu.tsx";

/**
 * Griff vorn an einer Position (#358): Ziehen verschiebt die Position, ein Klick, Enter oder Leertaste öffnet „Nach oben“
 * und „Nach unten“. Bei einem Block (Hauptposition mit Alternativen im Angebot) steht er an der ersten Zeile und
 * verschiebt alle; die übrigen Zeilen bekommen einen leeren Platz, damit die Felder bündig bleiben.
 */
export function PositionGriff({ list, block, griff }: { list: SortableList; block: SortableListBlock; griff: Griff | null }) {
  if (!griff) return <span aria-hidden="true" />;
  const erste = block.start + 1;
  const name = block.length > 1 ? `Positionen ${erste} bis ${erste + block.length - 1}` : `Position ${erste}`;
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
          disabled: block.index === list.blocks.length - 1,
          onSelect: () => list.move(block.index, block.index + 1),
        },
      ]}
    />
  );
}
