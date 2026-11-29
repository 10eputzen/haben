import { Fragment, type ReactNode } from "react";
import { type FormattedTextRun, parseTextBlocks } from "@haben/core";

/** Bereits zerlegter Text, etwa aus der Fußzeile, wo die Platzhalter erst danach eingesetzt sind; alles wird nur als Text gerendert */
export function FormattedRuns({ runs }: { runs: readonly FormattedTextRun[] }) {
  return (
    <span className="formatted-text">
      {runs.map((run, index) => {
        let content: ReactNode = run.text;
        if (run.underline) content = <u>{content}</u>;
        if (run.italic) content = <em>{content}</em>;
        if (run.bold) content = <strong>{content}</strong>;
        return <Fragment key={index}>{content}</Fragment>;
      })}
    </span>
  );
}

/**
 * Derselbe Parser wie im PDF; Nutzereingaben werden ausschließlich als Text gerendert. Listen (#1977) mit denselben Zeichen
 * und hängendem Einzug; die Nummer ist Text, weil Haben die getippte zeigt.
 */
export function FormattedText({ text }: { text: string }) {
  const blocks = parseTextBlocks(text);
  return blocks.map((block, index) => {
    if (block.kind === "paragraph") {
      // Wie im PDF: Der Browser verwirft den letzten Umbruch vor der Liste, so bleibt eine Leerzeile davor stehen
      return (
        <Fragment key={index}>
          <FormattedRuns runs={block.runs} />
          {index + 1 < blocks.length && "\n"}
        </Fragment>
      );
    }
    const List = block.ordered ? "ol" : "ul";
    return (
      <List key={index} className="formatted-list">
        {block.items.map((item, i) => (
          <li key={i}>
            <span className="formatted-list-marker" aria-hidden={block.ordered ? undefined : true}>
              {item.marker}
            </span>
            <FormattedRuns runs={item.runs} />
          </li>
        ))}
      </List>
    );
  });
}
