/**
 * Teksten van de seizoensexport bij Historie. Eigen prefix `seasonExport*`;
 * `strings.ts` spreidt `seasonExportNl`/`seasonExportEn` append-only in `nl` en
 * `en` (zelfde patroon als `calmStrings.ts`). Het exportbestand zelf is altijd
 * Nederlands, ongeacht de interfacetaal.
 */
export const seasonExportNl = {
  seasonExportBtn: 'Seizoensexport',
  seasonExportHint: 'Alle afgeronde wedstrijden in één bestand voor je seizoensanalyse.',
  seasonExportShareTitle: 'Seizoensexport',
  seasonExportShared: 'Seizoensexport gedeeld.',
  seasonExportDownloaded: 'Seizoensexport gedownload.',
  seasonExportEmpty: 'Er zijn nog geen afgeronde wedstrijden om te exporteren.',
  seasonExportReadError:
    'De wedstrijden konden niet (volledig) worden geladen. Er is geen bestand gemaakt. Probeer het opnieuw met verbinding.',
  seasonExportFailed: 'De seizoensexport is mislukt. Er is geen bestand gemaakt.',
};

export const seasonExportEn = {
  seasonExportBtn: 'Season export',
  seasonExportHint: 'All finished games in one file for your season analysis.',
  seasonExportShareTitle: 'Season export',
  seasonExportShared: 'Season export shared.',
  seasonExportDownloaded: 'Season export downloaded.',
  seasonExportEmpty: 'There are no finished games to export yet.',
  seasonExportReadError:
    'The games could not be loaded (completely). No file was created. Try again with a connection.',
  seasonExportFailed: 'The season export failed. No file was created.',
};
