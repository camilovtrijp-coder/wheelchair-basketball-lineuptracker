// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { CompositeCompletedGameRepository } from '../../src/infrastructure/game/CompositeCompletedGameRepository';
import type { CloudCompletedGameSource } from '../../src/infrastructure/game/FirestoreCompletedGameRepository';
import {
  readCompletedGamesForExport,
  type CompletedGameRepository,
  type CompletedGamesReadResult,
} from '../../src/application/game/CompletedGameRepository';
import { runSeasonExport } from '../../src/application/seasonExport/runSeasonExport';
import type { CompletedGame } from '../../src/domain/game/types';
import type { SyncState } from '../../src/domain/syncState';
import { buildBackupPayload } from '../../src/domain/backup/export';
import { parseBackupPayload } from '../../src/domain/backup/parse';
import { BackupPanel } from '../../src/ui/backup/BackupPanel';
import { DEFAULT_SETTINGS } from '../../src/domain/settings/types';
import type { Roster } from '../../src/domain/roster/types';
import type { AsyncSettingsRepository } from '../../src/application/settings/AsyncSettingsRepository';
import type { AsyncRosterRepository } from '../../src/application/roster/AsyncRosterRepository';
import type { GameRepository } from '../../src/application/game/GameRepository';

const downloadSpy = vi.hoisted(() => vi.fn());
vi.mock('../../src/infrastructure/backup/downloadBackupFile', () => ({
  downloadBackupFile: downloadSpy,
}));

afterEach(() => {
  cleanup();
  downloadSpy.mockClear();
});

const SYNCED: SyncState = { status: 'gesynchroniseerd', fromCache: false, hasPendingWrites: false };
const CACHED: SyncState = {
  status: 'lokaal-beschikbaar',
  fromCache: true,
  hasPendingWrites: false,
};

function game(overrides: Partial<CompletedGame> = {}): CompletedGame {
  const id = overrides.id ?? 'g1';
  return {
    id,
    organizationId: 'org-1',
    teamId: 'team-1',
    sourceGameId: `active-${id}`,
    opponent: 'Fictief Team',
    competition: '',
    date: '2026-01-01T12:00:00.000Z',
    players: [
      {
        id: 'p1',
        rosterId: 1,
        nr: '4',
        naam: 'Fictieve Speler',
        kl: '2.5',
        vrouw: false,
        jeugd: false,
        participate: true,
        start: true,
      },
    ],
    segments: [],
    scoreFor: 10,
    scoreAgainst: 8,
    quarterCount: 4,
    periodLabel: '',
    useClassLimit: false,
    revision: 0,
    deletedAt: null,
    deletedBy: null,
    ...overrides,
  };
}

class FakeLocal implements CompletedGameRepository {
  games: CompletedGame[] = [];
  strictStatus: CompletedGamesReadResult['status'] = 'ok';
  list() {
    return this.games;
  }
  safeList(): CompletedGamesReadResult {
    return { status: 'ok', games: this.games };
  }
  safeListStrict(): CompletedGamesReadResult {
    return this.strictStatus === 'error'
      ? { status: 'error', games: [] }
      : { status: this.games.length ? 'ok' : 'missing', games: this.games };
  }
  add(g: CompletedGame) {
    this.games = [g, ...this.games];
    return true;
  }
  remove(id: string) {
    this.games = this.games.filter((g) => g.id !== id);
    return true;
  }
  update() {
    return false;
  }
  replaceAll(games: CompletedGame[]) {
    this.games = games;
    return true;
  }
}

class FakeCloud implements CloudCompletedGameSource {
  private onNext: ((games: CompletedGame[], sync: SyncState) => void) | null = null;
  private onError: ((err: unknown) => void) | null = null;
  subscribe(
    onNext: (games: CompletedGame[], sync: SyncState) => void,
    onError?: (err: unknown) => void,
  ): () => void {
    this.onNext = onNext;
    this.onError = onError ?? null;
    return () => undefined;
  }
  emit(games: CompletedGame[], sync: SyncState = SYNCED) {
    this.onNext?.(games, sync);
  }
  fail(err: unknown = new Error('permission-denied')) {
    this.onError?.(err);
  }
}

const writer = { tombstoneCompletedGame: async () => ({ ok: true as const, revision: 1 }) };

function setup() {
  const local = new FakeLocal();
  const cloud = new FakeCloud();
  const repo = new CompositeCompletedGameRepository(local, cloud, writer);
  repo.subscribe(() => undefined);
  return { local, cloud, repo };
}

describe('Composite.safeListForBackup — back-up bevat wat Historie toont', () => {
  it('bevat een cloud-only wedstrijd (lokaal leeg, History toont 3)', () => {
    const { cloud, repo } = setup();
    cloud.emit([game({ id: 'a' }), game({ id: 'b' }), game({ id: 'c' })]);
    expect(repo.list()).toHaveLength(3);
    const backup = repo.safeListForBackup();
    expect(backup.status).toBe('ok');
    expect(backup.games.map((g) => g.id).sort()).toEqual(['a', 'b', 'c']);
    // De oude lokale-only strikte lijst bleef leeg (de gemelde bug):
    expect(repo.safeListStrict().games).toEqual([]);
  });

  it('is gelijk aan Historie voor lokaal + cloud, zonder duplicaten en zonder getombstoned', () => {
    const { local, cloud, repo } = setup();
    local.add(game({ id: 'lokaal', date: '2026-02-01T00:00:00.000Z' }));
    local.add(game({ id: 'beide', date: '2026-01-15T00:00:00.000Z' }));
    cloud.emit([
      game({ id: 'beide', date: '2026-01-15T00:00:00.000Z' }),
      game({ id: 'cloud', date: '2026-01-01T00:00:00.000Z' }),
      game({ id: 'weg', deletedAt: '2026-03-01T00:00:00.000Z', deletedBy: 'u1' }),
    ]);
    const ids = repo.safeListForBackup().games.map((g) => g.id);
    expect(ids).toEqual(repo.list().map((g) => g.id));
    expect(ids.sort()).toEqual(['beide', 'cloud', 'lokaal']);
  });

  it('faalt (error, geen games) zolang er nog geen cloudsnapshot is ontvangen', () => {
    const { local, repo } = setup();
    local.add(game({ id: 'lokaal' }));
    expect(repo.safeListForBackup()).toEqual({ status: 'error', games: [] });
  });

  it('faalt bij een alleen-cache (offline) cloudsnapshot', () => {
    const { local, cloud, repo } = setup();
    local.add(game({ id: 'lokaal' }));
    cloud.emit([game({ id: 'cloud' })], CACHED);
    expect(repo.safeListForBackup()).toEqual({ status: 'error', games: [] });
  });

  it('faalt na een cloud-leesfout (laatste snapshot kan achterlopen) tot er weer een snapshot is', () => {
    const { cloud, repo } = setup();
    cloud.emit([game({ id: 'cloud' })]);
    expect(repo.safeListForBackup().status).toBe('ok');
    cloud.fail();
    expect(repo.safeListForBackup()).toEqual({ status: 'error', games: [] });
    cloud.emit([game({ id: 'cloud' }), game({ id: 'nieuw' })]);
    expect(
      repo
        .safeListForBackup()
        .games.map((g) => g.id)
        .sort(),
    ).toEqual(['cloud', 'nieuw']);
  });

  it('faalt bij een lokale strikte leesfout', () => {
    const { local, cloud, repo } = setup();
    cloud.emit([game({ id: 'cloud' })]);
    local.strictStatus = 'error';
    expect(repo.safeListForBackup()).toEqual({ status: 'error', games: [] });
  });
});

describe('back-up gevolgd door import', () => {
  it('geeft dezelfde set terug zonder duplicaten naast cloudkopieën met hetzelfde id', () => {
    const { local, cloud, repo } = setup();
    cloud.emit([game({ id: 'a' }), game({ id: 'b', date: '2026-01-02T00:00:00.000Z' })]);
    const before = repo.list().map((g) => g.id);

    const payload = buildBackupPayload({ completedGames: repo.safeListForBackup().games });
    const parsed = parseBackupPayload(JSON.parse(JSON.stringify(payload)));
    expect(parsed.errors).toEqual([]);

    // Import zet lokaal terug (replaceAll); cloudkopieën met dezelfde ids blijven bestaan.
    expect(repo.replaceAll(parsed.data.completedGames ?? [])).toBe(true);
    const after = repo.list().map((g) => g.id);
    expect(after.slice().sort()).toEqual(before.slice().sort());
    expect(new Set(after).size).toBe(after.length);

    // Een tweede import is idempotent.
    repo.replaceAll(parsed.data.completedGames ?? []);
    expect(repo.list()).toHaveLength(2);
    expect(local.games).toHaveLength(2);
  });
});

function panelProps(completedGameRepo: CompletedGameRepository) {
  const settingsRepo = {
    read: async () => ({ ...DEFAULT_SETTINGS }),
    write: async () => ({ ok: true, settled: Promise.resolve({ ok: true }) }),
  } as unknown as AsyncSettingsRepository;
  const rosterRepo = {
    read: async () => [],
    write: async () => ({ ok: true, settled: Promise.resolve({ ok: true }) }),
  } as unknown as AsyncRosterRepository;
  const gameRepo = {
    read: () => null,
    safeRead: () => ({ status: 'ok', game: null }),
    write: () => true,
    clear: () => true,
  } as unknown as GameRepository;
  return {
    lang: 'nl' as const,
    canWrite: true,
    organizationId: 'org-1',
    teamId: 'team-1',
    organizationName: 'Org',
    teamName: 'Team',
    settings: { ...DEFAULT_SETTINGS, teamName: 'Team' },
    roster: [] as Roster,
    settingsRosterMode: 'cloud' as const,
    settingsRepo,
    rosterRepo,
    gameRepo,
    completedGameRepo,
    langRepo: { read: () => null, write: () => true },
    setLang: vi.fn(),
    onImported: vi.fn(),
  };
}

describe('BackupPanel — export in cloudmodus', () => {
  it('toont een foutmelding en downloadt NIETS als de cloudlijst niet bevestigd is', () => {
    const { repo } = setup(); // nog geen cloudsnapshot
    const { getByTestId } = render(<BackupPanel {...panelProps(repo)} />);
    fireEvent.click(getByTestId('backup-export-btn'));
    expect(downloadSpy).not.toHaveBeenCalled();
    expect(getByTestId('backup-error').textContent).toContain('geen back-up gemaakt');
  });

  it('downloadt een back-up met alle cloudwedstrijden als de lijst bevestigd is', () => {
    const { cloud, repo } = setup();
    cloud.emit([game({ id: 'a' }), game({ id: 'b' }), game({ id: 'c' })]);
    const { getByTestId } = render(<BackupPanel {...panelProps(repo)} />);
    fireEvent.click(getByTestId('backup-export-btn'));
    expect(downloadSpy).toHaveBeenCalledTimes(1);
    const payload = downloadSpy.mock.calls[0]![0] as {
      data: { completedGames: CompletedGame[] };
    };
    expect(payload.data.completedGames.map((g) => g.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('lokale modus (geen safeListForBackup) blijft de lokale lijst exporteren', () => {
    const local = new FakeLocal();
    local.add(game({ id: 'lokaal' }));
    const { getByTestId } = render(<BackupPanel {...panelProps(local)} />);
    fireEvent.click(getByTestId('backup-export-btn'));
    const payload = downloadSpy.mock.calls[0]![0] as {
      data: { completedGames: CompletedGame[] };
    };
    expect(payload.data.completedGames.map((g) => g.id)).toEqual(['lokaal']);
  });
});

describe('seizoensexport gebruikt dezelfde fail-closed bron als de back-up', () => {
  const settings = {
    teamName: 'Testteam',
    quarterCount: 4,
    useClassLimit: false,
    classBaseLimit: 14.5,
    maxBonus: 2.5,
  };
  function exportWith(repo: CompletedGameRepository) {
    const deliver = vi.fn(async () => 'downloaded' as const);
    const run = runSeasonExport({
      readGames: () => readCompletedGamesForExport(repo),
      settings,
      deliver,
      shareTitle: 'Seizoensexport',
    });
    return { run, deliver };
  }

  it('alleen-cache (offline) cloudlijst: geen bestand, ook al toont Historie wedstrijden', async () => {
    const { cloud, repo } = setup();
    cloud.emit([game({ id: 'a' }), game({ id: 'b' })], CACHED);
    expect(repo.list()).toHaveLength(2); // Historie toont ze wel
    const { run, deliver } = exportWith(repo);
    await expect(run).resolves.toBe('read-error');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('na een cloud-leesfout: geen bestand', async () => {
    const { cloud, repo } = setup();
    cloud.emit([game({ id: 'a' })]);
    cloud.fail();
    const { run, deliver } = exportWith(repo);
    await expect(run).resolves.toBe('read-error');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('server-bevestigde lijst: bestand met evenveel wedstrijden als Historie', async () => {
    const { local, cloud, repo } = setup();
    local.add(game({ id: 'lokaal', date: '2026-02-01T00:00:00.000Z' }));
    cloud.emit([game({ id: 'a' }), game({ id: 'b', date: '2026-01-02T00:00:00.000Z' })]);
    const { run, deliver } = exportWith(repo);
    await expect(run).resolves.toBe('downloaded');
    const json = (deliver.mock.calls[0] as unknown as [string])[0];
    expect(JSON.parse(json).games).toHaveLength(repo.list().length);
  });

  it('lokale modus: één onleesbaar item geeft een fout in plaats van een kortere lijst', async () => {
    const local = new FakeLocal();
    local.add(game({ id: 'lokaal' }));
    local.strictStatus = 'error';
    const { run, deliver } = exportWith(local);
    await expect(run).resolves.toBe('read-error');
    expect(deliver).not.toHaveBeenCalled();
  });
});
