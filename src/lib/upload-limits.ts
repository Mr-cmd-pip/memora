/**
 * Upload limits shared by the browser and the server, so the label, the
 * client-side precheck and the server's own check always agree.
 *
 * Vercel rejects request bodies over 4.5 MB before our code runs, so files
 * are capped at 4 MB, which leaves room for the multipart encoding overhead.
 */
export const MAX_UPLOAD_MB = 4;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const MAX_PDF_PAGES = 300;

export const MAX_UPLOAD_LABEL = `${MAX_UPLOAD_MB} MB`;
export const TOO_LARGE_MESSAGE = `Files can be up to ${MAX_UPLOAD_LABEL}.`;
