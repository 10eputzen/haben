// Absätze und Listen aus parseTextBlocks (packages/core, #1977). abschnitte setzt die Auszeichnungen eines Texts (formatted
// der Vorlage); ein Text ohne Liste setzt genau wie abschnitte allein. Eine Liste ist ein Raster: das Zeichen rechtsbündig in
// der Breite des längsten (9. und 10. untereinander), daneben der Text mit hängendem Einzug. Zwischen Absatz und Liste
// der Abstand zweier Zeilen, so stehen beide im selben Zeilenraster.
#let textbloecke(bloecke, abschnitte) = {
  for (i, teil) in bloecke.enumerate() {
    if teil.kind == "list" {
      // Am Rand des Texts der Abstand der Vorlage wie bei einem Absatz, zwischen zwei Blöcken der Zeilenabstand
      let rand(innen) = if innen { par.leading } else { auto }
      context block(above: rand(i > 0), below: rand(i + 1 < bloecke.len()), grid(
        columns: (auto, 1fr),
        column-gutter: 0.5em,
        row-gutter: par.leading,
        align: (right, left),
        ..teil.items.map(punkt => (punkt.marker, abschnitte(punkt.runs))).flatten(),
      ))
    } else {
      abschnitte(teil.runs)
      // Typst verwirft den letzten Umbruch eines Absatzes; so bleibt eine Leerzeile vor der Liste stehen
      if i + 1 < bloecke.len() { linebreak() }
    }
  }
}
