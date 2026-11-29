import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FooterAlignValuesField } from "./FooterLayoutFields.tsx";

/* „Werte bündig“ (#2047), wenn keines der zugeordneten Layouts footerRows kennt (Hinweis „aus“) */

const AUS = { aus: true, text: "Die Layouts „Klassisch“ und „Mahnung“ verwenden footerRows nicht." };

const checkbox = (checked: boolean) =>
  renderToStaticMarkup(createElement(() => FooterAlignValuesField({ checked, onChange: () => {}, hint: AUS }))).match(/<input[^>]*>/)![0];

describe("Werte bündig ohne passendes Layout", () => {
  it("lässt eine eingeschaltete Einstellung abschalten", () => {
    expect(checkbox(true)).not.toMatch(/disabled/);
  });

  it("lässt eine ausgeschaltete nicht einschalten", () => {
    expect(checkbox(false)).toMatch(/disabled/);
  });
});
