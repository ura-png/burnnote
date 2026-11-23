import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { STORAGE_BUCKET, isValidStorageFilePath } from '@/lib/crypto-server';
import { claimOnceDistributed } from '@/lib/rate-limit-server';

// Default hard cap for total active storage in `burnnote-files` (750 MB protects Supabase Free 1 GB tier)
const DEFAULT_MAX_STORAGE_BYTES = 750 * 1024 * 1024;

export function getMaxTotalStorageBytes(): number {
  const configured = Number(process.env.MAX_TOTAL_STORAGE_BYTES || '');
  if (Number.isFinite(configured) && configured >= 50 * 1024 * 1024) {
    return Math.floor(configured);
  }
  return DEFAULT_MAX_STORAGE_BYTES;
}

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

/**
 * Verify that an encrypted blob actually exists in `burnnote-files` and return its real stored byte size.
 * Closes the signed-URL size-bypass attack where a client claims 100 bytes to get a URL, then uploads 250 MB.
 */
export async function verifyUploadedStorageBlob(
  filePath: string
): Promise<{ exists: boolean; actualSizeBytes: number }> {
  if (!isSupabaseConfigured() || !isValidStorageFilePath(filePath)) {
    return { exists: false, actualSizeBytes: 0 };
  }

  try {
    const lastSlash = filePath.lastIndexOf('/');
    const folder = filePath.slice(0, lastSlash);
    const fileName = filePath.slice(lastSlash + 1);

    const { data, error } = await supabaseAdmin.storage
      .from(STORAGE_BUCKET)
      .list(folder, { limit: 20, search: fileName });

    if (error || !Array.isArray(data)) {
      return { exists: false, actualSizeBytes: 0 };
    }

    const match = data.find((item) => item.name === fileName);
    if (!match) {
      return { exists: false, actualSizeBytes: 0 };
    }

    const rawSize = Number((match.metadata as any)?.size ?? 0);
    if (Number.isFinite(rawSize) && rawSize > 0) {
      return {
        exists: true,
        actualSizeBytes: rawSize,
      };
    }

    // Fallback: if Storage list() omitted metadata.size, verify exact byte length via HEAD on a short-lived signed URL
    try {
      const { data: signed } = await supabaseAdmin.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(filePath, 30);
      if (signed?.signedUrl) {
        const headRes = await fetch(signed.signedUrl, {
          method: 'HEAD',
          signal: AbortSignal.timeout(4000),
        });
        if (headRes.ok) {
          const contentLen = Number(headRes.headers.get('content-length') || '0');
          if (Number.isFinite(contentLen) && contentLen > 0) {
            return { exists: true, actualSizeBytes: contentLen };
          }
        }
      }
    } catch {}

    return { exists: true, actualSizeBytes: 0 };
  } catch {
    return { exists: false, actualSizeBytes: 0 };
  }
}

/**
 * Track the latest pending (uncommitted) Signed Upload URL for a user in `public.security_state`.
 * Before issuing a new Signed Upload URL, if the user abandoned a previous upload without creating a note:
 *   1. Inspect its real size in Storage (detects PRO users uploading 250 MB after claiming 100 B).
 *   2. Immediately delete the abandoned orphan blob from `burnnote-files`.
 *   3. Flag `oversizedAbuse = true` so the caller can auto-ban the attacker immediately.
 */
export async function inspectAndPurgePreviousPendingUpload(
  userId: string,
  maxAllowedBytes: number
): Promise<{ oversizedAbuse: boolean }> {
  if (!isSupabaseConfigured() || !userId) return { oversizedAbuse: false };
  const stateKey = `pending_upload:${userId}`;
  try {
    const { data } = await supabaseAdmin
      .from('security_state')
      .select('state_value')
      .eq('state_key', stateKey)
      .maybeSingle();

    const prevPath = data?.state_value;
    if (!prevPath || !isValidStorageFilePath(prevPath)) {
      return { oversizedAbuse: false };
    }

    // Check if the previous upload was actually committed to a note
    const { data: noteRow } = await supabaseAdmin
      .from('notes')
      .select('id')
      .eq('file_path', prevPath)
      .maybeSingle();

    if (noteRow) {
      return { oversizedAbuse: false };
    }

    // Uncommitted orphan blob: inspect real size and purge immediately
    const blobCheck = await verifyUploadedStorageBlob(prevPath);
    let oversizedAbuse = false;
    if (blobCheck.exists) {
      if (blobCheck.actualSizeBytes > maxAllowedBytes) {
        oversizedAbuse = true;
      }
      await deleteStorageFile(prevPath);
    }

    await supabaseAdmin.from('security_state').delete().eq('state_key', stateKey);
    return { oversizedAbuse };
  } catch {
    return { oversizedAbuse: false };
  }
}

export async function recordPendingStorageUpload(userId: string, filePath: string): Promise<void> {
  if (!isSupabaseConfigured() || !userId || !isValidStorageFilePath(filePath)) return;
  try {
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await supabaseAdmin.from('security_state').upsert(
      {
        state_key: `pending_upload:${userId}`,
        state_value: filePath,
        expires_at: expiresAt,
        updated_at: nowIso,
      },
      { onConflict: 'state_key' }
    );
  } catch {}
}

export async function clearPendingStorageUpload(userId: string | null | undefined, filePath: string | null | undefined): Promise<void> {
  if (!isSupabaseConfigured() || !userId || !filePath) return;
  try {
    await supabaseAdmin
      .from('security_state')
      .delete()
      .eq('state_key', `pending_upload:${userId}`)
      .eq('state_value', filePath);
  } catch {}
}

/**
 * Compute approximate active file storage bytes across all active notes in `public.notes`.
 */
export async function getActiveStorageUsageBytes(): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  try {
    const { data } = await supabaseAdmin
      .from('notes')
      .select('file_size_bytes')
      .not('file_size_bytes', 'is', null)
      .limit(2000);
    if (!Array.isArray(data)) return 0;
    return data.reduce((sum: number, row: any) => sum + (Number(row.file_size_bytes) || 0), 0);
  } catch {
    return 0;
  }
}

export interface CleanupResult {
  purgedNotes: number;
  deletedExpiredFiles: number;
  deletedOrphanFiles: number;
}

/**
 * Purge all expired notes (`expires_at <= NOW()`) and delete their encrypted blobs
 * from `burnnote-files`, remove orphaned blobs whose notes have already been burned
 * (older than the 3-minute in-flight upload/download grace window), and prune stale security rows.
 */
export async function cleanupExpiredNotesAndFiles(): Promise<CleanupResult> {
  if (!isSupabaseConfigured()) {
    return { purgedNotes: 0, deletedExpiredFiles: 0, deletedOrphanFiles: 0 };
  }

  let purgedNotes = 0;
  const expiredFilePaths: string[] = [];

  // 1. Atomically purge expired rows via purge_expired_notes() RPC (or paginated fallback query)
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
      const nowIso = new Date().toISOString();
      for (let page = 0; page < 5; page++) {
        const { data: expired } = await supabaseAdmin
          .from('notes')
          .select('id, file_path')
          .lte('expires_at', nowIso)
          .limit(500);

        if (!expired || expired.length === 0) break;
        const ids = expired.map((n: any) => n.id);
        await supabaseAdmin.from('notes').delete().in('id', ids);
        purgedNotes += ids.length;
        for (const n of expired as any[]) {
          if (n.file_path && isValidStorageFilePath(n.file_path)) {
            expiredFilePaths.push(n.file_path);
          }
        }
        if (expired.length < 500) break;
      }
    }
  } catch {}

  const deletedExpiredFiles = await deleteStorageFilesBatch(expiredFilePaths);

  // 2. Paginated sweep of orphaned blobs under `notes/<noteId>/` whose parent note no longer exists
  let deletedOrphanFiles = 0;
  try {
    const graceCutoffMs = Date.now() - 3 * 60 * 1000;
    const orphanPaths: string[] = [];

    for (let page = 0; page < 10; page++) {
      const offset = page * 100;
      const { data: folders, error: listErr } = await supabaseAdmin.storage
        .from(STORAGE_BUCKET)
        .list('notes', { limit: 100, offset });

      if (listErr || !folders || folders.length === 0) break;

      const candidateNoteIds = folders
        .map((f) => f.name)
        .filter((name) => /^[A-Za-z0-9_-]{8,64}$/.test(name));

      if (candidateNoteIds.length > 0) {
        const { data: existingRows } = await supabaseAdmin
          .from('notes')
          .select('id')
          .in('id', candidateNoteIds);
        const activeIds = new Set((existingRows || []).map((r: any) => r.id));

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
      }

      if (folders.length < 100) break;
    }

    deletedOrphanFiles = await deleteStorageFilesBatch(orphanPaths);
  } catch {}

  // 3. Prune expired rate-limit buckets, expired IP bans, and stale security_logs (>30d / >5000 rows)
  try {
    const { error: pruneErr } = await supabaseAdmin.rpc('purge_security_tables');
    if (pruneErr) {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      await supabaseAdmin.from('security_logs').delete().lt('created_at', thirtyDaysAgo);
    }
  } catch {}

  return { purgedNotes, deletedExpiredFiles, deletedOrphanFiles };
}

/**
 * Throttled opportunistic cleanup (runs at most once every 5 minutes globally via distributed lock).
 * Guarantees expired notes and orphaned files are continuously purged even on Vercel Hobby daily cron.
 */
export async function maybeTriggerBackgroundCleanup(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const acquired = await claimOnceDistributed('auto_cleanup_5m', 300);
    if (!acquired) return;
    cleanupExpiredNotesAndFiles().catch(() => {});
  } catch {}
}
