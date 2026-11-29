export type SeasonExportDelivery = 'shared' | 'downloaded' | 'cancelled';

/**
 * Web Share API met bestand (telefoon), anders download via een tijdelijke
 * `<a download>` (laptop). Zelfde patroon als `shareOrDownloadCsv`, maar met een
 * resultaat zodat de UI kan melden wat er gebeurde. Een door de gebruiker
 * geannuleerd deelvenster (`AbortError`) is geen fout en leidt niet tot een
 * download; een andere deelfout valt terug op download.
 */
export async function shareOrDownloadSeasonExport(
  json: string,
  filename: string,
  shareTitle: string,
): Promise<SeasonExportDelivery> {
  const blob = new Blob([json], { type: 'application/json' });
  let file: File | null = null;
  try {
    file = new File([blob], filename, { type: 'application/json' });
  } catch {
    file = null;
  }

  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[]; title: string }) => Promise<void>;
  };
  if (file && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: shareTitle });
      return 'shared';
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
      // Andere deelfout: val terug op een gewone download.
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'downloaded';
}
