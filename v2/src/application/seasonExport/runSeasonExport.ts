import type { CompletedGamesReadResult } from '../game/CompletedGameRepository';
import {
  buildSeasonExport,
  seasonExportFilename,
  type SeasonExportSettingsInput,
} from '../../domain/seasonExport';
import type { SeasonExportDelivery } from '../../infrastructure/seasonExport/shareOrDownloadSeasonExport';

export type SeasonExportOutcome = SeasonExportDelivery | 'empty' | 'read-error' | 'failed';

export interface RunSeasonExportDeps {
  /**
   * De Historie-lijst, fail-closed (`readCompletedGamesForExport`): `error`
   * zolang de cloudlijst niet server-bevestigd is (ook alleen-cache/offline).
   */
  readGames: () => CompletedGamesReadResult;
  settings: SeasonExportSettingsInput;
  deliver: (json: string, filename: string, shareTitle: string) => Promise<SeasonExportDelivery>;
  shareTitle: string;
  /** `true` zolang de cloudhistorie ontbreekt of onleesbaar is: de lijst kan dan onvolledig zijn. */
  historyIncomplete?: boolean;
  /** Aantal wedstrijden dat Historie op dit moment toont; een verschil komt als waarschuwing in het bestand. */
  expectedGameCount?: number;
  now?: Date;
}

/**
 * Leest de historie, bouwt de export en levert die af. Bij een leesfout of een
 * mogelijk onvolledige historie komt er NOOIT een bestand (liever een melding
 * dan een export met een lege of korte lijst); bij 0 wedstrijden ook niet.
 */
export async function runSeasonExport(deps: RunSeasonExportDeps): Promise<SeasonExportOutcome> {
  if (deps.historyIncomplete) return 'read-error';
  let read: CompletedGamesReadResult;
  try {
    read = deps.readGames();
  } catch {
    return 'read-error';
  }
  if (read.status === 'error') return 'read-error';
  const games = read.games.filter((g) => g.deletedAt == null);
  if (games.length === 0) return 'empty';
  try {
    const now = deps.now ?? new Date();
    const payload = buildSeasonExport({
      games,
      settings: deps.settings,
      now,
      expectedGameCount: deps.expectedGameCount ?? games.length,
    });
    return await deps.deliver(
      JSON.stringify(payload),
      seasonExportFilename(deps.settings.teamName, now),
      deps.shareTitle,
    );
  } catch {
    return 'failed';
  }
}
