/**
 * Seizoensexport (`lineup-tracker-season`, schemaVersion 1) — het bestand dat de
 * coach na elke wedstrijd in een los analysedashboard laadt. Pure data, geen
 * DOM/storage. Formaat en privacyregels: `docs/season-export.md`.
 *
 * Verhoog `SEASON_EXPORT_SCHEMA_VERSION` bij elke wijziging die niet
 * achterwaarts compatibel is (veld verwijderd/hernoemd/andere betekenis).
 * Een extra optioneel veld is wél compatibel.
 */
export const SEASON_EXPORT_TYPE = 'lineup-tracker-season';
export const SEASON_EXPORT_SCHEMA_VERSION = 1;

/** Waarschuwing: stabiele `code` (voor het dashboard) plus Nederlandse `text`. */
export interface SeasonExportWarning {
  code: string;
  text: string;
  quarter?: number;
  count?: number;
  seconds?: number;
  expectedSeconds?: number;
}

export interface SeasonExportSettings {
  quarterCount: number;
  useClassLimit: boolean;
  classBaseLimit: number;
  maxBonus: number;
}

export interface SeasonExportPlayer {
  /** `GamePlayer.rosterId` als tekst: stabiel over wedstrijden, ook bij een ander rugnummer. */
  id: string;
  nr: string;
  name: string;
  /** Klasse als getal; `null` als de opgeslagen klasse geen getal is. */
  class: number | null;
  /** `vrouw`-vlag (categorie 1). */
  tag1: boolean;
  /** `jeugd`-vlag (categorie 2). */
  tag2: boolean;
}

export interface SeasonExportSegment {
  quarter: number;
  /** Volgorde binnen de wedstrijd (0-gebaseerd): kwart, dan verstreken begintijd. */
  index: number;
  /** Verstreken seconden sinds de start van het kwart (ook bij een aftellende klok). */
  beginSec: number;
  endSec: number;
  durationSec: number;
  /** `SeasonExportPlayer.id`'s van de opgeslagen opstelling (normaal 5). */
  playerIds: string[];
  pointsFor: number;
  pointsAgainst: number;
  /** Eigen turnovers in dit segment; ontbrekend in de bron = 0. */
  turnovers: number;
  /** Som van de klassen op het veld (zoals opgeslagen); alleen betekenisvol als `game.useClassLimit`. */
  classTotal: number;
  /** Toegestane klassesom incl. bonus (`Segment.allowed`); idem. */
  classLimit: number;
}

export interface SeasonExportTotals {
  durationSec: number;
  pointsFor: number;
  pointsAgainst: number;
  turnovers: number;
}

export interface SeasonExportGame {
  id: string;
  date: string;
  opponent: string;
  competition: string;
  /** `true` als er minstens één correctie in het logboek staat; de segmenten bevatten de correcties al. */
  corrected: boolean;
  quarterCount: number;
  useClassLimit: boolean;
  result: 'W' | 'L' | 'D';
  totals: SeasonExportTotals;
  segments: SeasonExportSegment[];
  warnings: SeasonExportWarning[];
}

export interface SeasonExport {
  type: typeof SEASON_EXPORT_TYPE;
  schemaVersion: number;
  exportedAt: string;
  teamName: string;
  settings: SeasonExportSettings;
  players: SeasonExportPlayer[];
  games: SeasonExportGame[];
  /** Waarschuwingen over het bestand als geheel (bv. aantal wedstrijden); leeg als alles klopt. */
  warnings: SeasonExportWarning[];
}
