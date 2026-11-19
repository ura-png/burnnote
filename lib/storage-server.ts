import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { STORAGE_BUCKET, isValidStorageFilePath } from '@/lib/crypto-server';

/**
 * Delete a single encrypted blob from private bucket `burnnote-files`.
 * Safely no-ops if filePath is not a valid `notes/<noteId>/<randomId>.bin` path.
 */
export async function deleteStorageFile(filePath: string | null | undefined): Promise<boolean> {
  if (!isSupabaseConfigured() || !isValidStorageFilePath(filePath)) {
    return false;
  }
  try {
    const { error } = await supabaseAdmin.storage.from(STORAGE_BUCKET).remove([filePath]);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Delete multiple encrypted blobs from `burnnote-files` in batches.
 */
export async function deleteStorageFilesBatch(filePaths: string[]): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  const validPaths = Array.from(new Set(filePaths.filter((p) => isValidStorageFilePath(p))));
  if (validPaths.length === 0) return 0;

  let deleted = 0;
  const chunkSize = 50;
  for (let i = 0; i < validPaths.length; i += chunkSize) {
    const batch = validPaths.slice(i, i + chunkSize);
    try {
      const { error } = await supabaseAdmin.storage.from(STORAGE_BUCKET).remove(batch);
      if (!error) {
        deleted += batch.length;
      }
    } catch {}
  }
  return deleted;
}

export interface CleanupResult {
  purgedNotes: number;
  deletedExpiredFiles: number;
  deletedOrphanFiles: number;
}

/**
 * Purge all expired notes (`expires_at <= NOW()`) and delete their encrypted blobs
 * from `burnnote-files`, plus remove orphaned blobs whose notes have already been burned
 * and are older than the 5-minute in-flight download grace window.
 */
export async function cleanupExpiredNotesAndFiles(): Promise<CleanupResult> {
  if (!isSupabaseConfigured()) {
    return { purgedNotes: 0, deletedExpiredFiles: 0, deletedOrphanFiles: 0 };
  }

  let purgedNotes = 0;
  const expiredFilePaths: string[] = [];

  // 1. Atomically purge expired rows via purge_expired_notes() RPC (or fallback query)
  try {
    const { data: rpcRows, error: rpcErr } = await supabaseAdmin.rpc('purge_expired_notes');
    if (!rpcErr && Array.isArray(rpcRows)) {
      purgedNotes = rpcRows.length;
      for (const row of rpcRows as Array<{ deleted_id: string; deleted_file_path: string | null }>) {
        if (row.deleted_file_path && isValidStorageFilePath(row.deleted_file_path)) {
          expiredFilePaths.push(row.deleted_file_path);
        }
      }
    } else {
      // Fallback if migration_stage5_storage.sql RPC isn't applied yet
      const nowIso = new Date().toISOString();
      const { data: expired } = await supabaseAdmin
        .from('notes')
        .select('id, file_path')
        .lte('expires_at', nowIso)
        .limit(500);

      if (expired && expired.length > 0) {
        const ids = expired.map((n: any) => n.id);
        await supabaseAdmin.from('notes').delete().in('id', ids);
        purgedNotes = ids.length;
        for (const n of expired as any[]) {
          if (n.file_path && isValidStorageFilePath(n.file_path)) {
            expiredFilePaths.push(n.file_path);
          }
        }
      }
    }
  } catch {}

  const deletedExpiredFiles = await deleteStorageFilesBatch(expiredFilePaths);

  // 2. Sweep orphaned blobs under `notes/<noteId>/` whose parent note no longer exists
  //    (covers abandoned uploads or burned notes whose tab closed before burn beacon completed)
  let deletedOrphanFiles = 0;
  try {
    const { data: folders, error: listErr } = await supabaseAdmin.storage
      .from(STORAGE_BUCKET)
      .list('notes', { limit: 200 });

    if (!listErr && folders && folders.length > 0) {
      const candidateNoteIds = folders
        .map((f) => f.name)
        .filter((name) => /^[A-Za-z0-9_-]{8,64}$/.test(name));

      if (candidateNoteIds.length > 0) {
        const { data: existingRows } = await supabaseAdmin
          .from('notes')
          .select('id')
          .in('id', candidateNoteIds);
        const activeIds = new Set((existingRows || []).map((r: any) => r.id));

        const graceCutoffMs = Date.now() - 5 * 60 * 1000; // 5-minute grace window for active uploads/downloads
        const orphanPaths: string[] = [];

        for (const noteId of candidateNoteIds) {
          if (activeIds.has(noteId)) continue;
          const { data: files } = await supabaseAdmin.storage
            .from(STORAGE_BUCKET)
            .list(`notes/${noteId}`, { limit: 20 });

          for (const file of files || []) {
            const createdMs = file.created_at ? new Date(file.created_at).getTime() : 0;
            if (createdMs === 0 || createdMs < graceCutoffMs) {
              const fullPath = `notes/${noteId}/${file.name}`;
              if (isValidStorageFilePath(fullPath)) {
                orphanPaths.push(fullPath);
              }
            }
          }
        }

        deletedOrphanFiles = await deleteStorageFilesBatch(orphanPaths);
      }
    }
  } catch {}

  return { purgedNotes, deletedExpiredFiles, deletedOrphanFiles };
}
