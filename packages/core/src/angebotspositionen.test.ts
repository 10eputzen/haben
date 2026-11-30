import { describe, expect, it } from "vitest";
import { alternativeMain, chosenLines, choiceProblem, continuesQuoteBlock, countsInTotal, quoteLineKindProblem } from "./angebotspositionen.ts";
import { listBlocks, moveBlock } from "./reihenfolge.ts";

const lines = [
  { position: 1, kind: null },
  { position: 2, kind: "alternative" as const },
  { position: 3, kind: "alternative" as const },
  { position: 4, kind: null },
  { position: 5, kind: "optional" as const },
  { position: 6, kind: "optional" as const },
];

describe("Optionale und alternative Positionen", () => {
  it("zählen nicht zur Summe des Angebots", () => {
    expect(lines.filter(countsInTotal).map((l) => l.position)).toEqual([1, 4]);
  });

  it("eine Alternative gehört zur Hauptposition davor", () => {
    expect(alternativeMain(lines, 2)).toBe(1);
    expect(alternativeMain(lines, 3)).toBe(1);
    expect(alternativeMain(lines, 4)).toBeNull();
  });

  it("Alternative braucht eine Hauptposition, mindestens eine Position zählt", () => {
    expect(quoteLineKindProblem(lines)).toBeNull();
    expect(quoteLineKindProblem([{ position: 1, kind: "alternative" }])).toBe("Position 1: Eine Alternative steht unter ihrer Hauptposition");
    expect(
      quoteLineKindProblem([
        { position: 1, kind: null },
        { position: 2, kind: "optional" },
        { position: 3, kind: "alternative" },
      ]),
    ).toBe("Position 3: Eine Alternative steht unter ihrer Hauptposition");
    expect(quoteLineKindProblem([{ position: 1, kind: "optional" }])).toBe("Mindestens eine Position muss zur Angebotssumme zählen");
  });

  it("ohne Auswahl gelten die Hauptpositionen, keine optionale", () => {
    expect(chosenLines(lines, []).map((l) => l.position)).toEqual([1, 4]);
  });

  it("gewählte Alternative ersetzt ihre Hauptposition, optionale kommen dazu", () => {
    expect(chosenLines(lines, [3, 6]).map((l) => l.position)).toEqual([3, 4, 6]);
  });

  it("je Hauptposition höchstens eine Alternative, nur Positionen des Angebots", () => {
    expect(choiceProblem(lines, [2, 3])).toBe("Zu Position 1 ist nur eine Alternative wählbar");
    expect(choiceProblem(lines, [1])).toBe("Position 1 ist weder optional noch Alternative");
    expect(choiceProblem(lines, [9])).toBe("Position 9 gibt es im Angebot nicht");
    expect(choiceProblem(lines, [2, 5, 6])).toBeNull();
  });
});

describe("Verschieben im Angebot (#358)", () => {
  const blocks = (kinds: ("optional" | "alternative" | null)[]) => listBlocks(kinds.length, (i) => continuesQuoteBlock(kinds, i));

  it("Hauptposition und ihre Alternativen bilden einen Block", () => {
    expect(blocks(lines.map((l) => l.kind))).toEqual([
      { start: 0, length: 3 },
      { start: 3, length: 1 },
      { start: 4, length: 1 },
      { start: 5, length: 1 },
    ]);
  });

  it("eine Alternative ohne Hauptposition davor steht für sich", () => {
    expect(blocks(["optional", "alternative", null])).toEqual([
      { start: 0, length: 1 },
      { start: 1, length: 1 },
      { start: 2, length: 1 },
    ]);
  });

  it("eine Alternative unter einer optionalen Position hängt nicht an der Hauptposition darüber", () => {
    // [1] [2] [3]: die Alternative 3 hat keine Hauptposition (2 ist optional) und wandert nicht mit 2
    expect(blocks([null, "optional", "alternative"])).toEqual([
      { start: 0, length: 1 },
      { start: 1, length: 1 },
      { start: 2, length: 1 },
    ]);
  });

  it("nach dem Verschieben gehört jede Alternative noch zu ihrer Hauptposition", () => {
    const verschieben = (list: typeof lines, from: number, to: number) => moveBlock(list, blocks(list.map((l) => l.kind)), from, to);
    // Blöcke [1 2 3] [4] [5] [6]: die optionale Position 5 ganz nach oben, danach der Block der Position 1 ans Ende
    const moved = verschieben(verschieben(lines, 2, 0), 1, 3);
    const renumbered = moved.map((l, i) => ({ ...l, old: l.position, position: i + 1 }));
    expect(renumbered.map((l) => l.old)).toEqual([5, 4, 6, 1, 2, 3]);
    expect(quoteLineKindProblem(renumbered)).toBeNull();
    expect(alternativeMain(renumbered, 5)).toBe(4);
    expect(alternativeMain(renumbered, 6)).toBe(4);
  });
});
