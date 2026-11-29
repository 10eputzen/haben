import { describe, expect, it } from "vitest";
import { parseTextBlocks } from "./text-blocks.ts";
import { parseTextFormatting, plainFormattedText } from "./text-format.ts";

const run = (text: string, style: Partial<{ bold: boolean; italic: boolean; underline: boolean }> = {}) => ({
  text,
  bold: false,
  italic: false,
  underline: false,
  ...style,
});
const absatz = (text: string) => ({ kind: "paragraph", runs: parseTextFormatting(text) });
const punkt = (marker: string, text: string) => ({ marker, runs: parseTextFormatting(text) });

describe("Absätze und Listen in Belegtexten (#1977)", () => {
  it("lässt Text ohne Liste als einen Absatz mit denselben Abschnitten wie bisher", () => {
    const text = "*Leistungsumfang*\n\nSystempflege und _Kontrolle_\nC:\\Projekte\\_alt\\";
    expect(parseTextBlocks(text)).toEqual([{ kind: "paragraph", runs: parseTextFormatting(text) }]);
  });

  it("macht aus - und * am Zeilenanfang eine Aufzählung und aus 1. eine nummerierte Liste", () => {
    expect(parseTextBlocks("Enthalten:\n- *Sichtprüfung* aller Geräte\n* Prüfbuch\n\nAblauf:\n1. Termin\n2. Prüfung")).toEqual([
      absatz("Enthalten:"),
      { kind: "list", ordered: false, items: [{ marker: "•", runs: [run("Sichtprüfung", { bold: true }), run(" aller Geräte")] }, punkt("•", "Prüfbuch")] },
      absatz("\nAblauf:"),
      { kind: "list", ordered: true, items: [punkt("1.", "Termin"), punkt("2.", "Prüfung")] },
    ]);
  });

  it("zeigt die getippte Nummer und zählt nicht um", () => {
    expect(parseTextBlocks("3. Plombe\n9. Druck\n10. Plakette")).toEqual([
      { kind: "list", ordered: true, items: [punkt("3.", "Plombe"), punkt("9.", "Druck"), punkt("10.", "Plakette")] },
    ]);
  });

  it("beginnt eine neue Liste beim Wechsel zwischen Aufzählung und Nummerierung und nach einer Leerzeile", () => {
    expect(parseTextBlocks("- a\n1. b\n\n2. c")).toEqual([
      { kind: "list", ordered: false, items: [punkt("•", "a")] },
      { kind: "list", ordered: true, items: [punkt("1.", "b")] },
      { kind: "paragraph", runs: [] },
      { kind: "list", ordered: true, items: [punkt("2.", "c")] },
    ]);
  });

  it("braucht das Zeichen am Zeilenanfang mit Leerzeichen und Text dahinter", () => {
    const text = "*fett* bleibt fett\n-5,00 € Nachlass\n  - eingerückt\n- \n1.000 Stück\n2026.";
    expect(parseTextBlocks(text)).toEqual([{ kind: "paragraph", runs: parseTextFormatting(text) }]);
    expect(parseTextFormatting("*fett* bleibt")[0]).toEqual(run("fett", { bold: true }));
  });

  it("hält eine Zeile mit \\ vor dem Zeichen wörtlich, ohne den Rückstrich", () => {
    const text = "\\1. Rate fällig am 01.12.\n\\- 50,00 € Rabatt\n\\* Sternchen";
    expect(parseTextBlocks(text)).toEqual([{ kind: "paragraph", runs: [run("1. Rate fällig am 01.12.\n- 50,00 € Rabatt\n* Sternchen")] }]);
    expect(plainFormattedText(text)).toBe("1. Rate fällig am 01.12.\n- 50,00 € Rabatt\n* Sternchen");
  });

  it("lässt den Rückstrich mitten in der Zeile und vor anderen Zeichen stehen", () => {
    expect(plainFormattedText("a \\- b\n\\-5 €\n\\1.2")).toBe("a \\- b\n\\-5 €\n\\1.2");
  });

  it("behält Pfade und Auszeichnungen in einem Punkt wie im Absatz", () => {
    expect(parseTextBlocks("- C:\\Projekte\\_alt\\ sichern\n- _kursiv_ und __unterstrichen__")).toEqual([
      { kind: "list", ordered: false, items: [punkt("•", "C:\\Projekte\\_alt\\ sichern"), punkt("•", "_kursiv_ und __unterstrichen__")] },
    ]);
  });

  it("lässt eine Auszeichnung wie bisher über Zeilen und die Grenze zur Liste reichen, wie im XML", () => {
    expect(parseTextBlocks("*Umfang:\n- A\n- B*")).toEqual([
      { kind: "paragraph", runs: [run("Umfang:", { bold: true })] },
      {
        kind: "list",
        ordered: false,
        items: [
          { marker: "•", runs: [run("A", { bold: true })] },
          { marker: "•", runs: [run("B", { bold: true })] },
        ],
      },
    ]);
    expect(plainFormattedText("*Umfang:\n- A\n- B*")).toBe("Umfang:\n- A\n- B");
  });

  it("hält \\* am Zeilenanfang wörtlich, auch in einer offenen Auszeichnung", () => {
    expect(parseTextFormatting("*fett\n\\* Punkt")).toEqual([run("*fett\n* Punkt")]);
    expect(parseTextFormatting("Achtung *alle\n\\* Geräte*")).toEqual([run("Achtung "), run("alle\n* Geräte", { bold: true })]);
    expect(parseTextBlocks("*fett\n\\* Punkt")).toEqual([{ kind: "paragraph", runs: [run("*fett\n* Punkt")] }]);
  });

  it("liefert für leeren Text keine Blöcke", () => {
    expect(parseTextBlocks("")).toEqual([]);
  });
});

describe("Klartext für das E-Rechnungs-XML", () => {
  it("behält - und 1. wie getippt", () => {
    expect(plainFormattedText("Ablauf:\n- *Termin*\n1. Prüfung")).toBe("Ablauf:\n- Termin\n1. Prüfung");
  });
});
