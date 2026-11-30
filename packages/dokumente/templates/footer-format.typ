// In den tatsächlichen Schnitten messen. Nur Wörter, die zu breit sind, bekommen Umbruchstellen.
#let footer-wrap(runs, breite, run-style) = {
  let je-zeichen = runs.map(run => run.text.clusters().map(_ => run)).flatten()
  let marken = ()
  let wortanfang = 0
  for wort in runs.map(run => run.text).join("").split(" ") {
    let laenge = wort.clusters().len()
    let teil = je-zeichen.slice(wortanfang, calc.min(wortanfang + laenge, je-zeichen.len()))
    // In den tatsächlichen Schnitten messen, auch wenn nur ein Teil des Worts ausgezeichnet ist
    let stuecke = ()
    for (z, run) in wort.clusters().zip(teil) {
      if stuecke.len() > 0 and stuecke.at(-1).run == run { stuecke.at(-1).text += z } else { stuecke.push((run: run, text: z)) }
    }
    let zu-breit = stuecke.len() > 0 and measure(stuecke.map(s => run-style(s.run, text(s.text))).join()).width > breite
    marken += range(laenge).map(_ => zu-breit)
    marken.push(false)
    wortanfang += laenge + 1
  }
  let stelle = 0
  for run in runs {
    let zeichen = run.text.clusters()
    let start = stelle
    run-style(run, text(zeichen.enumerate().map(((i, z)) => if marken.at(start + i, default: false) { z + "\u{200B}" } else { z }).join("")))
    stelle += zeichen.len()
  }
}

#let footer-layout-col(zeilen, breite, run-style) = context {
  let normal(runs) = footer-wrap(runs, breite, run-style)
  let labels = zeilen.filter(zeile => "label" in zeile)
  if labels.len() == 0 {
    zeilen.map(zeile => normal(zeile.runs)).join(linebreak())
  } else {
    let abstand = (0.5em).to-absolute()
    let label-breite = calc.min(
      (breite - abstand) / 2,
      calc.max(..labels.map(zeile => measure(zeile.label.map(run => run-style(run, text(run.text))).join()).width)),
    )
    let wert-breite = breite - label-breite - abstand
    let zellen = zeilen.map(zeile => if "label" in zeile {
      (footer-wrap(zeile.label, label-breite, run-style), footer-wrap(zeile.runs, wert-breite, run-style))
    } else {
      (grid.cell(colspan: 2, if zeile.runs.all(run => run.text == "") { box(height: 0.7em) } else { normal(zeile.runs) }),)
    }).flatten()
    grid(columns: (label-breite, wert-breite), column-gutter: abstand, row-gutter: 0.45em, align: top + left, ..zellen)
  }
}
