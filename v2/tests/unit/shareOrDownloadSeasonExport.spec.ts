// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { shareOrDownloadSeasonExport } from '../../src/infrastructure/seasonExport/shareOrDownloadSeasonExport';

type NavLike = { share?: unknown; canShare?: unknown };

function setNav(props: NavLike) {
  for (const key of ['share', 'canShare'] as const) {
    Object.defineProperty(navigator, key, {
      configurable: true,
      value: props[key],
    });
  }
}

afterEach(() => {
  setNav({});
  vi.restoreAllMocks();
});

function spyDownload() {
  (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:test';
  (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
  return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
}

describe('infrastructure/seasonExport — shareOrDownloadSeasonExport', () => {
  it('deelt het bestand via Web Share als dat kan', async () => {
    const share = vi.fn(async () => {});
    setNav({ share, canShare: () => true });
    const click = spyDownload();
    await expect(
      shareOrDownloadSeasonExport('{}', 'roba-seizoen-20261129.json', 'Titel'),
    ).resolves.toBe('shared');
    expect(share).toHaveBeenCalledTimes(1);
    const arg = (share.mock.calls[0] as unknown[])[0] as { files: File[]; title: string };
    expect(arg.files[0]!.name).toBe('roba-seizoen-20261129.json');
    expect(arg.files[0]!.type).toBe('application/json');
    expect(click).not.toHaveBeenCalled();
  });

  it('downloadt als delen niet beschikbaar is', async () => {
    setNav({});
    const click = spyDownload();
    await expect(shareOrDownloadSeasonExport('{}', 'x.json', 'T')).resolves.toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('een geannuleerd deelvenster (AbortError) is geen fout en geen download', async () => {
    const abort = Object.assign(new Error('geannuleerd'), { name: 'AbortError' });
    setNav({ share: vi.fn(async () => Promise.reject(abort)), canShare: () => true });
    const click = spyDownload();
    await expect(shareOrDownloadSeasonExport('{}', 'x.json', 'T')).resolves.toBe('cancelled');
    expect(click).not.toHaveBeenCalled();
  });

  it('een andere deelfout valt terug op download', async () => {
    setNav({ share: vi.fn(async () => Promise.reject(new Error('stuk'))), canShare: () => true });
    const click = spyDownload();
    await expect(shareOrDownloadSeasonExport('{}', 'x.json', 'T')).resolves.toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);
  });
});
