import { shellui } from '@shellui/sdk';
import { isValidFileName, joinPath } from '@/lib/format';
import { unwrapStorage } from '@/lib/shellStorage';

export type UploadFilesResult = {
  rejected: boolean;
  uploaded: number;
};

/**
 * Upload files whose names pass the same rules as rename.
 * Invalid names are skipped and do not call `upload`.
 */
export async function uploadAcceptedFiles(
  bucket: string,
  destPrefix: string,
  files: readonly File[],
  onPath?: (path: string) => void,
): Promise<UploadFilesResult> {
  let rejected = false;
  let uploaded = 0;
  let storage: ReturnType<typeof shellui.storage.from> | null = null;

  for (const file of files) {
    if (!isValidFileName(file.name)) {
      rejected = true;
      continue;
    }
    const path = joinPath(destPrefix, file.name);
    onPath?.(path);
    storage ??= shellui.storage.from(bucket);
    unwrapStorage(await storage.upload(path, file, { upsert: true }));
    uploaded += 1;
  }

  return { rejected, uploaded };
}
