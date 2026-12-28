/**
 * Largest multipart body the web tier forwards: the backend's
 * create-content body limit (34 MiB, 4 files of 8 MiB plus form overhead).
 */
export const MAX_MULTIPART_BYTES = 34 * 1024 * 1024;
