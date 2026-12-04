/** Limits shared by the notes workspace (client and server). */

/** Days a note stays in the trash before it's deleted for good. */
export const TRASH_DAYS = 30;
/** Notes per import request; the browser splits bigger imports into batches. */
export const MAX_IMPORT_BATCH = 50;
/** Most files one import accepts. */
export const MAX_IMPORT_FILES = 500;
/** Largest file accepted for import (a note can hold 200,000 characters). */
export const MAX_IMPORT_FILE_BYTES = 1024 * 1024;
/** Largest export zip accepted for import. */
export const MAX_IMPORT_ZIP_BYTES = 20 * 1024 * 1024;
/** Payload budget for one import request (the server-action limit is 6 MB). */
export const IMPORT_BATCH_BYTES = 4 * 1024 * 1024;
