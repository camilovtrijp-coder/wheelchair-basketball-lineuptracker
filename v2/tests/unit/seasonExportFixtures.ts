// Fictieve fixtures voor de seizoensexport-tests (geen echte namen of data).
// Drie wedstrijden met als totaal 100:00 speeltijd, 160 voor, 111 tegen (+49)
// en 23 turnovers: 68-45 (40:00, 9 TO), 23-17 (20:00, 5 TO), 69-49 (40:00, 9 TO).
import type { CompletedGame, GamePlayer, Segment } from '../../src/domain/game/types';

export const ROSTER = [
  { rosterId: 1, nr: '4', naam: 'Speler Een', kl: '1.0' },
  { rosterId: 2, nr: '5', naam: 'Speler Twee', kl: '2.0' },
  { rosterId: 3, nr: '7', naam: 'Speler Drie', kl: '2.5' },
  { rosterId: 4, nr: '8', naam: 'Speler Vier', kl: '3.0' },
  { rosterId: 5, nr: '9', naam: 'Speler Vijf', kl: '3.5' },
  { rosterId: 6, nr: '10', naam: 'Speler Zes', kl: '4.5' },
];

/** Per wedstrijd nieuwe UUID's (`GamePlayer.id`), zoals de app dat doet. */
export function gamePlayers(prefix: string, overrides: Record<number, Partial<GamePlayer>> = {}) {
  return ROSTER.map((r): GamePlayer => ({
    id: `${prefix}-p${r.rosterId}`,
    rosterId: r.rosterId,
    nr: r.nr,
    naam: r.naam,
    kl: r.kl,
    vrouw: r.rosterId === 2,
    jeugd: r.rosterId === 6,
    participate: true,
    start: false,
    ...overrides[r.rosterId],
  }));
}

function split(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const rest = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < rest ? 1 : 0));
}

export interface FixtureOptions {
  id: string;
  date: string;
  scoreFor: number;
  scoreAgainst: number;
  tov: number;
  /** Aantal kwarten (elk 600 s, twee segmenten van 300 s). */
  quarters: number;
  clockDown?: boolean;
  players?: GamePlayer[];
  deletedAt?: string | null;
  corrections?: CompletedGame['corrections'];
}

export function fixtureGame(o: FixtureOptions): CompletedGame {
  const players = o.players ?? gamePlayers(o.id);
  const n = o.quarters * 2;
  const pf = split(o.scoreFor, n);
  const pa = split(o.scoreAgainst, n);
  const tv = split(o.tov, n);
  const lineups = [
    [1, 2, 3, 4, 5],
    [2, 3, 4, 5, 6],
  ];
  const segments: Segment[] = Array.from({ length: n }, (_, i) => {
    const q = Math.floor(i / 2) + 1;
    const half = i % 2; // 0 = eerste 300 s van het kwart
    const from = half * 300;
    const to = from + 300;
    const ids = lineups[half]!.map((rid) => players.find((p) => p.rosterId === rid)!.id);
    return {
      id: `${o.id}-s${i}`,
      quarter: q,
      beginSec: o.clockDown ? 600 - from : from,
      endSec: o.clockDown ? 600 - to : to,
      durSec: 300,
      lineup: ids,
      pf: pf[i]!,
      pa: pa[i]!,
      classSum: 12.5 + half,
      allowed: 14.5,
      over: false,
      tov: tv[i]!,
    };
  });
  return {
    id: o.id,
    organizationId: 'org-geheim',
    teamId: 'team-geheim',
    sourceGameId: `active-${o.id}`,
    opponent: `Tegenstander ${o.id}`,
    competition: 'Competitie',
    date: o.date,
    players,
    segments,
    scoreFor: o.scoreFor,
    scoreAgainst: o.scoreAgainst,
    quarterCount: o.quarters,
    periodLabel: '',
    useClassLimit: true,
    revision: 0,
    deletedAt: o.deletedAt ?? null,
    deletedBy: o.deletedAt ? 'uid-verwijderaar' : null,
    ...(o.corrections
      ? { corrections: o.corrections, correctedAt: '2026-11-22T10:00:00.000Z' }
      : {}),
  };
}

export const SETTINGS = {
  teamName: 'RoBa',
  quarterCount: 4,
  useClassLimit: true,
  classBaseLimit: 14.5,
  maxBonus: 2.5,
};

export function threeGames(): CompletedGame[] {
  return [
    fixtureGame({
      id: 'g1',
      date: '2026-10-30T19:00:00.000Z',
      scoreFor: 68,
      scoreAgainst: 45,
      tov: 9,
      quarters: 4,
    }),
    fixtureGame({
      id: 'g2',
      date: '2026-11-08T14:00:00.000Z',
      scoreFor: 23,
      scoreAgainst: 17,
      tov: 5,
      quarters: 2,
    }),
    fixtureGame({
      id: 'g3',
      date: '2026-11-21T19:00:00.000Z',
      scoreFor: 69,
      scoreAgainst: 49,
      tov: 9,
      quarters: 4,
      // Ander rugnummer en nieuwe game-player-UUID's, zelfde rosterId.
      players: gamePlayers('g3', { 1: { nr: '44' } }),
      corrections: [
        {
          id: 'c1',
          segmentId: 'g3-s0',
          at: '2026-11-22T10:00:00.000Z',
          by: 'uid-corrector@voorbeeld.nl',
          before: { quarter: 1, beginSec: 0, endSec: 300, pf: 1, pa: 1, tov: 0 },
          after: { quarter: 1, beginSec: 0, endSec: 300, pf: 9, pa: 6, tov: 1 },
        },
      ],
    }),
  ];
}
