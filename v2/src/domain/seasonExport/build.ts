import type { CompletedGame, GamePlayer, Segment } from '../game/types';
import type { AnalysisGame } from '../stats/types';
import type { Settings } from '../settings/types';
import { segmentTurnovers } from '../game/tracking';
import { sumTurnovers, totalSegmentSeconds } from '../game/turnoverStats';
import { computeDataQualityWarnings } from '../trends/dataQuality';
import { QUARTER_SECONDS } from '../trends/trendsScope';
import { mapDataQualityWarning } from './warnings';
import {
  SEASON_EXPORT_SCHEMA_VERSION,
  SEASON_EXPORT_TYPE,
  type SeasonExport,
  type SeasonExportGame,
  type SeasonExportPlayer,
  type SeasonExportSegment,
  type SeasonExportWarning,
} from './types';

export type SeasonExportSettingsInput = Pick<
  Settings,
  'teamName' | 'quarterCount' | 'useClassLimit' | 'classBaseLimit' | 'maxBonus'
>;

export interface BuildSeasonExportInput {
  /** Afgeronde wedstrijden zoals Historie ze toont (verwijderde worden hier ook nog uitgefilterd). */
  games: readonly CompletedGame[];
  settings: SeasonExportSettingsInput;
  now?: Date;
  /** Aantal wedstrijden dat Historie toont; verschil met de export geeft een bestandswaarschuwing. */
  expectedGameCount?: number;
}

/**
 * Een segment bewaart de klok zoals ingevoerd: bij een aftellende klok (v1/v2
 * `clockDown`) loopt de tijd van 600 naar 0 (`beginSec > endSec`), anders van 0
 * naar 600. `CompletedGame` onthoudt `clockDown` niet; we leiden het per
 * wedstrijd af (komt in een segment begin > eind voor, dan telt de wedstrijd
 * af). Een wedstrijd met alleen segmenten van 0 seconden geldt als oplopend.
 */
function countsDown(segments: readonly Segment[]): boolean {
  return segments.some((s) => s.beginSec > s.endSec);
}

function elapsed(raw: number, down: boolean): number {
  return down ? QUARTER_SECONDS - raw : raw;
}

function toAnalysisGame(g: CompletedGame): AnalysisGame {
  return {
    id: g.id,
    opponent: g.opponent,
    competition: g.competition,
    date: g.date,
    players: g.players,
    segments: g.segments,
    scoreFor: g.scoreFor,
    scoreAgainst: g.scoreAgainst,
    isCurrent: false,
    quarterCount: g.quarterCount,
    useClassLimit: g.useClassLimit === true,
  };
}

function toPlayer(p: GamePlayer): SeasonExportPlayer {
  const cls = Number.parseFloat(p.kl);
  return {
    id: String(p.rosterId),
    nr: p.nr,
    name: p.naam,
    class: Number.isFinite(cls) ? cls : null,
    tag1: p.vrouw === true,
    tag2: p.jeugd === true,
  };
}

function buildGame(g: CompletedGame): { game: SeasonExportGame; usedPlayers: GamePlayer[] } {
  const byId = new Map(g.players.map((p) => [p.id, p]));
  const down = countsDown(g.segments);
  const used = new Map<number, GamePlayer>();

  const exportable: { seg: Segment; ids: string[]; b: number; e: number; orig: number }[] = [];
  g.segments.forEach((seg, orig) => {
    const ids: string[] = [];
    for (const id of seg.lineup) {
      const p = byId.get(id);
      if (!p) return; // PARTIAL segment: niet exporteren (de waarschuwing meldt het).
      ids.push(String(p.rosterId));
      used.set(p.rosterId, p);
    }
    exportable.push({
      seg,
      ids,
      b: elapsed(seg.beginSec, down),
      e: elapsed(seg.endSec, down),
      orig,
    });
  });
  exportable.sort((a, b) => a.seg.quarter - b.seg.quarter || a.b - b.b || a.orig - b.orig);

  const segments: SeasonExportSegment[] = exportable.map((x, index) => ({
    quarter: x.seg.quarter,
    index,
    beginSec: x.b,
    endSec: x.e,
    durationSec: x.seg.durSec,
    playerIds: x.ids,
    pointsFor: x.seg.pf,
    pointsAgainst: x.seg.pa,
    turnovers: segmentTurnovers(x.seg),
    classTotal: x.seg.classSum,
    classLimit: x.seg.allowed,
  }));

  const totals = {
    durationSec: totalSegmentSeconds(g.segments),
    pointsFor: g.scoreFor,
    pointsAgainst: g.scoreAgainst,
    turnovers: sumTurnovers(g.segments),
  };

  const warnings: SeasonExportWarning[] = computeDataQualityWarnings(
    [toAnalysisGame(g)],
    new Set([g.id]),
  ).map(mapDataQualityWarning);

  // Zelfcontrole: de geëxporteerde segmenten moeten optellen tot de totalen.
  // Niets wordt stilzwijgend gecorrigeerd; een verschil wordt gemeld.
  const sum = segments.reduce(
    (a, s) => ({
      sec: a.sec + s.durationSec,
      pf: a.pf + s.pointsFor,
      pa: a.pa + s.pointsAgainst,
      tov: a.tov + s.turnovers,
    }),
    { sec: 0, pf: 0, pa: 0, tov: 0 },
  );
  if (sum.sec !== totals.durationSec || sum.tov !== totals.turnovers) {
    warnings.push({
      code: 'segments-total-mismatch',
      text: `Segmenten tellen op tot ${sum.sec} s en ${sum.tov} turnovers; totalen zijn ${totals.durationSec} s en ${totals.turnovers}`,
    });
  }
  if (sum.pf !== totals.pointsFor || sum.pa !== totals.pointsAgainst) {
    warnings.push({
      code: 'segments-score-mismatch',
      text: `Segmenten tellen op tot ${sum.pf}–${sum.pa}; de uitslag is ${totals.pointsFor}–${totals.pointsAgainst}`,
    });
  }

  return {
    game: {
      id: g.id,
      date: g.date,
      opponent: g.opponent,
      competition: g.competition,
      corrected: (g.corrections?.length ?? 0) > 0,
      quarterCount: g.quarterCount,
      useClassLimit: g.useClassLimit === true,
      result: g.scoreFor > g.scoreAgainst ? 'W' : g.scoreFor < g.scoreAgainst ? 'L' : 'D',
      totals,
      segments,
      warnings,
    },
    usedPlayers: [...used.values()],
  };
}

/**
 * Bouwt de seizoensexport. Rekent niets zelf uit wat Stats/Trends al uitrekenen:
 * speeltijd en turnovers komen uit `turnoverStats`, de waarschuwingen uit
 * `computeDataQualityWarnings`, de klassewaarden zoals opgeslagen op het segment.
 * Verwijderde wedstrijden (`deletedAt`) zijn nooit mee.
 */
export function buildSeasonExport(input: BuildSeasonExportInput): SeasonExport {
  const included = input.games
    .filter((g) => g.deletedAt == null)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const games: SeasonExportGame[] = [];
  const latestPlayer = new Map<number, GamePlayer>();
  for (const g of included) {
    const built = buildGame(g);
    games.push(built.game);
    // Oplopende datum: een latere wedstrijd overschrijft (nr/naam/klasse zoals het laatst gebruikt).
    for (const p of built.usedPlayers) latestPlayer.set(p.rosterId, p);
  }

  const players = [...latestPlayer.values()]
    .map(toPlayer)
    .sort((a, b) => Number(a.id) - Number(b.id));

  const warnings: SeasonExportWarning[] = [];
  if (input.expectedGameCount !== undefined && input.expectedGameCount !== games.length) {
    warnings.push({
      code: 'game-count-mismatch',
      count: games.length,
      text: `Export bevat ${games.length} wedstrijden; Historie toont ${input.expectedGameCount}`,
    });
  }

  return {
    type: SEASON_EXPORT_TYPE,
    schemaVersion: SEASON_EXPORT_SCHEMA_VERSION,
    exportedAt: (input.now ?? new Date()).toISOString(),
    teamName: input.settings.teamName,
    settings: {
      quarterCount: input.settings.quarterCount,
      useClassLimit: input.settings.useClassLimit,
      classBaseLimit: input.settings.classBaseLimit,
      maxBonus: input.settings.maxBonus,
    },
    players,
    games,
    warnings,
  };
}
