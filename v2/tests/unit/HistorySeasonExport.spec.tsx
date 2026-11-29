// @vitest-environment jsdom
// Knop "Seizoensexport" bij Historie: zichtbaarheid, NL/EN, uitgeschakeld zonder wedstrijden,
// bestandsnaam en melding bij een leesfout (dan nooit een bestand).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/preact';
import { HistoryPanel } from '../../src/ui/game/HistoryPanel';
import type { CompletedGamesReadResult } from '../../src/application/game/CompletedGameRepository';
import { SETTINGS, threeGames } from './seasonExportFixtures';

const deliver = vi.hoisted(() => vi.fn());
vi.mock('../../src/infrastructure/seasonExport/shareOrDownloadSeasonExport', () => ({
  shareOrDownloadSeasonExport: deliver,
}));

afterEach(() => {
  cleanup();
  deliver.mockReset();
});

function renderPanel(
  readGames: () => CompletedGamesReadResult,
  opts: { lang?: 'nl' | 'en'; games?: ReturnType<typeof threeGames>; cloudSync?: null } = {},
) {
  return render(
    <HistoryPanel
      lang={opts.lang ?? 'nl'}
      games={opts.games ?? threeGames()}
      teamName="RoBa"
      openId={null}
      onOpenChange={vi.fn()}
      onDeleteGame={vi.fn()}
      canWrite={true}
      saveError={false}
      cloudSync={opts.cloudSync}
      seasonExport={{ settings: SETTINGS, readGames }}
    />,
  );
}

describe('ui/game/HistoryPanel — seizoensexport', () => {
  it('toont de knop in het Nederlands en Engels', () => {
    const ok = () => ({ status: 'ok' as const, games: threeGames() });
    const nl = renderPanel(ok);
    expect(nl.getByTestId('season-export-btn').textContent).toBe('Seizoensexport');
    cleanup();
    const en = renderPanel(ok, { lang: 'en' });
    const btn = en.getByTestId('season-export-btn');
    expect(btn.textContent).toBe('Season export');
    const hintId = btn.getAttribute('aria-describedby');
    expect(hintId).toBeTruthy();
    expect(en.container.querySelector(`#${hintId}`)?.textContent).toBe(
      'All finished games in one file for your season analysis.',
    );
  });

  it('zonder seizoensexport-prop is er geen knop', () => {
    const { queryByTestId } = render(
      <HistoryPanel
        lang="nl"
        games={threeGames()}
        teamName="RoBa"
        openId={null}
        onOpenChange={vi.fn()}
        onDeleteGame={vi.fn()}
        canWrite={true}
        saveError={false}
      />,
    );
    expect(queryByTestId('season-export-btn')).toBeNull();
  });

  it('is uitgeschakeld zonder afgeronde wedstrijden', () => {
    const { getByTestId } = renderPanel(() => ({ status: 'missing', games: [] }), { games: [] });
    expect((getByTestId('season-export-btn') as HTMLButtonElement).disabled).toBe(true);
  });

  it('levert bij een klik één bestand met de juiste naam af en meldt dat', async () => {
    deliver.mockResolvedValue('downloaded');
    const { getByTestId } = renderPanel(() => ({ status: 'ok', games: threeGames() }));
    fireEvent.click(getByTestId('season-export-btn'));
    await waitFor(() =>
      expect(getByTestId('season-export-status').textContent).toContain('gedownload'),
    );
    expect(deliver).toHaveBeenCalledTimes(1);
    const [json, filename] = deliver.mock.calls[0] as [string, string];
    expect(filename).toMatch(/^roba-seizoen-\d{8}\.json$/);
    expect(JSON.parse(json).games).toHaveLength(3);
  });

  it('leesfout: foutmelding en geen bestand', async () => {
    const { getByTestId } = renderPanel(() => ({ status: 'error', games: [] }));
    fireEvent.click(getByTestId('season-export-btn'));
    await waitFor(() =>
      expect(getByTestId('season-export-status').textContent).toContain('Er is geen bestand'),
    );
    expect(getByTestId('season-export-status').getAttribute('role')).toBe('alert');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('cloudmodus zonder geladen cloudhistorie: geen bestand', async () => {
    const { getByTestId } = renderPanel(() => ({ status: 'ok', games: threeGames() }), {
      cloudSync: null,
    });
    fireEvent.click(getByTestId('season-export-btn'));
    await waitFor(() => expect(getByTestId('season-export-status')).toBeTruthy());
    expect(deliver).not.toHaveBeenCalled();
  });
});
