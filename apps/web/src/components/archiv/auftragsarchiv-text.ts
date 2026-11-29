/** Der Satz über die im Umzug archivierten Auftragsdokumente, mit Einzahl bei einem Dokument (#2108) */
export function auftragsarchivText(anzahl: number, ohnePdf: number): string {
  return `${anzahl} ${anzahl === 1 ? "Auftragsdokument" : "Auftragsdokumente"} archiviert; ${ohnePdf} ohne PDF.`;
}
