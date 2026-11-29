import { describe, it, expect, vi } from 'vitest';
import { runSeasonExport } from '../../src/application/seasonExport/runSeasonExport';
import { SETTINGS, threeGames } from './seasonExportFixtures';

const NOW = new Date(2026, 10, 29, 12, 0, 0);

function deps(overrides: Partial<Parameters<typeof runSeasonExport>[0]> = {}) {
  const deliver = vi.fn(async () => 'downloaded' as const);
  return {
    deliver,
    args: {
      readGames: () => ({ status: 'ok' as const, games: threeGames() }),
      settings: SETTINGS,
      deliver,
      shareTitle: 'Seizoensexport',
      now: NOW,
      ...overrides,
    },
  };
}

describe('application/seasonExport — runSeasonExport', () => {
  it('levert één bestand met de juiste naam en een geldige export af', async () => {
    const { deliver, args } = deps();
    await expect(runSeasonExport(args)).resolves.toBe('downloaded');
    expect(deliver).toHaveBeenCalledTimes(1);
    const [json, filename, title] = deliver.mock.calls[0] as unknown as [string, string, string];
    expect(filename).toBe('roba-seizoen-20261129.json');
    expect(title).toBe('Seizoensexport');
    const parsed = JSON.parse(json);
    expect(parsed.type).toBe('lineup-tracker-season');
    expect(parsed.games).toHaveLength(3);
  });

  it('meldt in het bestand als Historie een ander aantal wedstrijden toont', async () => {
    const { deliver, args } = deps({ expectedGameCount: 4 });
    await expect(runSeasonExport(args)).resolves.toBe('downloaded');
    const [json] = deliver.mock.calls[0] as unknown as [string];
    expect(JSON.parse(json).warnings).toMatchObject([{ code: 'game-count-mismatch', count: 3 }]);
    const same = deps({ expectedGameCount: 3 });
    await runSeasonExport(same.args);
    const [json2] = same.deliver.mock.calls[0] as unknown as [string];
    expect(JSON.parse(json2).warnings).toEqual([]);
  });

  it('leesfout: geen bestand, geen lege lijst', async () => {
    const { deliver, args } = deps({ readGames: () => ({ status: 'error', games: [] }) });
    await expect(runSeasonExport(args)).resolves.toBe('read-error');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('een gooiende leesfunctie telt als leesfout', async () => {
    const { deliver, args } = deps({
      readGames: () => {
        throw new Error('kapot');
      },
    });
    await expect(runSeasonExport(args)).resolves.toBe('read-error');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('mogelijk onvolledige cloudhistorie: geen bestand', async () => {
    const { deliver, args } = deps({ historyIncomplete: true });
    await expect(runSeasonExport(args)).resolves.toBe('read-error');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('0 wedstrijden: geen bestand', async () => {
    const { deliver, args } = deps({ readGames: () => ({ status: 'missing', games: [] }) });
    await expect(runSeasonExport(args)).resolves.toBe('empty');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('een falende aflevering wordt gemeld als mislukt', async () => {
    const deliver = vi.fn(async () => {
      throw new Error('nee');
    });
    const { args } = deps();
    await expect(runSeasonExport({ ...args, deliver })).resolves.toBe('failed');
  });

  it('geeft het resultaat van delen door (gedeeld/geannuleerd)', async () => {
    const shared = deps();
    shared.deliver.mockResolvedValueOnce('shared' as never);
    await expect(runSeasonExport(shared.args)).resolves.toBe('shared');
    const cancelled = deps();
    cancelled.deliver.mockResolvedValueOnce('cancelled' as never);
    await expect(runSeasonExport(cancelled.args)).resolves.toBe('cancelled');
  });
});
