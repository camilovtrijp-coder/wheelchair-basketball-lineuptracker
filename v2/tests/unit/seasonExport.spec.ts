import { describe, it, expect } from 'vitest';
import { buildSeasonExport, seasonExportFilename } from '../../src/domain/seasonExport';
import type { CompletedGame } from '../../src/domain/game/types';
import { fixtureGame, gamePlayers, SETTINGS, threeGames } from './seasonExportFixtures';

const NOW = new Date('2026-11-29T09:00:00.000Z');
const build = (games: CompletedGame[], extra = {}) =>
  buildSeasonExport({ games, settings: SETTINGS, now: NOW, ...extra });

describe('domain/seasonExport — buildSeasonExport', () => {
  it('geeft de envelop uit het formaat (type, versie, team, instellingen)', () => {
    const out = build(threeGames());
    expect(out.type).toBe('lineup-tracker-season');
    expect(out.schemaVersion).toBe(1);
    expect(out.exportedAt).toBe('2026-11-29T09:00:00.000Z');
    expect(out.teamName).toBe('RoBa');
    expect(out.settings).toEqual({
      quarterCount: 4,
      useClassLimit: true,
      classBaseLimit: 14.5,
      maxBonus: 2.5,
    });
  });

  it('bevat evenveel wedstrijden als Historie, oplopend op datum', () => {
    const games = threeGames().reverse(); // Historie toont nieuwste eerst
    const out = build(games, { expectedGameCount: games.length });
    expect(out.games).toHaveLength(3);
    expect(out.games.map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
    expect(out.warnings).toEqual([]);
  });

  it('controlewaarden: samen 100:00, 160 voor, 111 tegen, +49 en 23 turnovers', () => {
    const out = build(threeGames());
    const sum = (f: (g: (typeof out.games)[number]) => number) =>
      out.games.reduce((a, g) => a + f(g), 0);
    expect(sum((g) => g.totals.durationSec)).toBe(6000);
    expect(sum((g) => g.totals.pointsFor)).toBe(160);
    expect(sum((g) => g.totals.pointsAgainst)).toBe(111);
    expect(sum((g) => g.totals.pointsFor - g.totals.pointsAgainst)).toBe(49);
    expect(sum((g) => g.totals.turnovers)).toBe(23);
    expect(out.games.map((g) => [g.totals.pointsFor, g.totals.pointsAgainst])).toEqual([
      [68, 45],
      [23, 17],
      [69, 49],
    ]);
  });

  it('per wedstrijd is de som van de segmenten gelijk aan totals en aan de uitslag', () => {
    const out = build(threeGames());
    for (const g of out.games) {
      const s = g.segments.reduce(
        (a, x) => ({
          sec: a.sec + x.durationSec,
          pf: a.pf + x.pointsFor,
          pa: a.pa + x.pointsAgainst,
          tov: a.tov + x.turnovers,
        }),
        { sec: 0, pf: 0, pa: 0, tov: 0 },
      );
      expect(s).toEqual({
        sec: g.totals.durationSec,
        pf: g.totals.pointsFor,
        pa: g.totals.pointsAgainst,
        tov: g.totals.turnovers,
      });
      expect(g.warnings).toEqual([]);
    }
    expect(out.games.map((g) => g.result)).toEqual(['W', 'W', 'W']);
  });

  it('segmenten: index, kwart, 5 speler-id’s, klassewaarden en turnovers zoals opgeslagen', () => {
    const g1 = build(threeGames()).games[0]!;
    expect(g1.segments).toHaveLength(8);
    expect(g1.segments.map((s) => s.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(g1.segments[0]).toMatchObject({
      quarter: 1,
      beginSec: 0,
      endSec: 300,
      durationSec: 300,
      playerIds: ['1', '2', '3', '4', '5'],
      classTotal: 12.5,
      classLimit: 14.5,
    });
    expect(g1.segments[1]).toMatchObject({ beginSec: 300, endSec: 600, classTotal: 13.5 });
    expect(g1.segments[7]!.quarter).toBe(4);
  });

  it('speler-id blijft stabiel (rosterId) ook als het rugnummer wijzigt of de game-UUID anders is', () => {
    const out = build(threeGames());
    const ids = new Set(out.games.flatMap((g) => g.segments.flatMap((s) => s.playerIds)));
    expect([...ids].sort()).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(out.players).toHaveLength(6);
    const p1 = out.players.find((p) => p.id === '1')!;
    expect(p1).toEqual({
      id: '1',
      nr: '44',
      name: 'Speler Een',
      class: 1,
      tag1: false,
      tag2: false,
    });
    const p2 = out.players.find((p) => p.id === '2')!;
    expect(p2).toMatchObject({ class: 2, tag1: true, tag2: false });
    expect(out.players.find((p) => p.id === '6')).toMatchObject({ class: 4.5, tag2: true });
  });

  it('neemt alleen spelers op die in een geëxporteerd segment voorkomen', () => {
    const game = fixtureGame({
      id: 'x',
      date: '2026-11-01T10:00:00.000Z',
      scoreFor: 10,
      scoreAgainst: 8,
      tov: 2,
      quarters: 1,
    });
    // Speler 6 speelt in de tweede helft; knip die helft weg.
    const trimmed = { ...game, segments: game.segments.slice(0, 1) };
    const out = build([trimmed]);
    expect(out.players.map((p) => p.id)).toEqual(['1', '2', '3', '4', '5']);
  });

  it('verwijderde wedstrijden zijn nooit mee', () => {
    const games = threeGames();
    games.push(
      fixtureGame({
        id: 'weg',
        date: '2026-11-25T10:00:00.000Z',
        scoreFor: 50,
        scoreAgainst: 40,
        tov: 3,
        quarters: 1,
        deletedAt: '2026-11-26T10:00:00.000Z',
      }),
    );
    const out = build(games);
    expect(out.games.map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
  });

  it('gecorrigeerde wedstrijd: corrected=true, de segmenten bevatten de opgeslagen waarden', () => {
    const out = build(threeGames());
    expect(out.games.map((g) => g.corrected)).toEqual([false, false, true]);
  });

  it('geen gebruikers-id’s, e-mailadressen, organisatie-ids of logo in het bestand', () => {
    const json = JSON.stringify(build(threeGames()));
    for (const secret of [
      'uid-corrector',
      'uid-verwijderaar',
      'org-geheim',
      'team-geheim',
      'active-g1',
      '@',
      'logoUri',
      'organizationId',
      'teamId',
      'deletedBy',
      'correctedBy',
      'corrections',
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  it('aftellende klok: begin/eind worden verstreken seconden binnen het kwart', () => {
    const game = fixtureGame({
      id: 'cd',
      date: '2026-11-01T10:00:00.000Z',
      scoreFor: 20,
      scoreAgainst: 10,
      tov: 2,
      quarters: 2,
      clockDown: true,
    });
    expect(game.segments[0]).toMatchObject({ beginSec: 600, endSec: 300 });
    const segs = build([game]).games[0]!.segments;
    expect(segs.map((s) => [s.quarter, s.beginSec, s.endSec, s.durationSec])).toEqual([
      [1, 0, 300, 300],
      [1, 300, 600, 300],
      [2, 0, 300, 300],
      [2, 300, 600, 300],
    ]);
  });

  it('warnings: codes + Nederlandse tekst uit Data quality (kwart zonder segment, geen turnovers)', () => {
    const base = fixtureGame({
      id: 'w',
      date: '2026-11-01T10:00:00.000Z',
      scoreFor: 20,
      scoreAgainst: 10,
      tov: 0,
      quarters: 2,
    });
    // Kwart 3 en 4 bestaan niet (quarterCount 4) en geen enkel segment heeft `tov`.
    const game: CompletedGame = {
      ...base,
      quarterCount: 4,
      segments: base.segments.map((s) => {
        const copy = { ...s };
        delete copy.tov;
        return copy;
      }),
    };
    const w = build([game]).games[0]!.warnings;
    expect(w.map((x) => x.code).sort()).toEqual(
      [
        'missing-turnovers',
        'playtime-below-total',
        'quarter-without-segments',
        'quarter-without-segments',
      ].sort(),
    );
    expect(w.find((x) => x.code === 'quarter-without-segments' && x.quarter === 3)?.text).toBe(
      'Kwart 3 heeft geen segment',
    );
    expect(w.find((x) => x.code === 'playtime-below-total')).toMatchObject({
      seconds: 1200,
      expectedSeconds: 2400,
      text: 'Speeltijd 20:00 van 40:00',
    });
  });

  it('meldt een segment met onbekende speler, laat het weg en meldt het totaalverschil', () => {
    const g = fixtureGame({
      id: 'p',
      date: '2026-11-01T10:00:00.000Z',
      scoreFor: 20,
      scoreAgainst: 10,
      tov: 4,
      quarters: 1,
    });
    const broken: CompletedGame = {
      ...g,
      segments: [
        g.segments[0]!,
        { ...g.segments[1]!, lineup: ['onbekend', ...g.segments[1]!.lineup.slice(1)] },
      ],
    };
    const out = build([broken]).games[0]!;
    expect(out.segments).toHaveLength(1);
    const codes = out.warnings.map((x) => x.code);
    expect(codes).toContain('partial-segments-excluded');
    expect(codes).toContain('segments-total-mismatch');
    expect(codes).toContain('segments-score-mismatch');
    // Niets stilzwijgend gecorrigeerd: de totalen blijven die van de wedstrijd.
    expect(out.totals).toMatchObject({
      durationSec: 600,
      pointsFor: 20,
      pointsAgainst: 10,
      turnovers: 4,
    });
  });

  it('meldt een uitslag die niet bij de segmenten past zonder iets te corrigeren', () => {
    const g = fixtureGame({
      id: 's',
      date: '2026-11-01T10:00:00.000Z',
      scoreFor: 20,
      scoreAgainst: 10,
      tov: 2,
      quarters: 1,
    });
    const out = build([{ ...g, scoreFor: 25 }]).games[0]!;
    expect(out.totals.pointsFor).toBe(25);
    expect(out.warnings.map((x) => x.code)).toEqual(['segments-score-mismatch']);
  });

  it('meldt een verschil tussen het aantal wedstrijden in de export en in Historie', () => {
    const out = build(threeGames(), { expectedGameCount: 4 });
    expect(out.warnings).toMatchObject([{ code: 'game-count-mismatch', count: 3 }]);
  });

  it('klasse die geen getal is wordt null; lege lijst geeft een geldige lege export', () => {
    const g = fixtureGame({
      id: 'k',
      date: '2026-11-01T10:00:00.000Z',
      scoreFor: 1,
      scoreAgainst: 0,
      tov: 0,
      quarters: 1,
      players: gamePlayers('k', { 3: { kl: 'x' } }),
    });
    expect(build([g]).players.find((p) => p.id === '3')?.class).toBeNull();
    const empty = build([]);
    expect(empty.games).toEqual([]);
    expect(empty.players).toEqual([]);
  });
});

describe('domain/seasonExport — seasonExportFilename', () => {
  it('geeft roba-seizoen-JJJJMMDD.json', () => {
    expect(seasonExportFilename('RoBa', new Date(2026, 10, 29))).toBe('roba-seizoen-20261129.json');
  });
  it('slugt accenten/spaties en valt terug zonder teamnaam', () => {
    expect(seasonExportFilename('Café Ünited 1', new Date(2026, 0, 5))).toBe(
      'cafe-united-1-seizoen-20260105.json',
    );
    expect(seasonExportFilename('', new Date(2026, 0, 5))).toBe(
      'lineup-tracker-seizoen-20260105.json',
    );
  });
});
