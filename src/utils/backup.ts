import { copyFile, access } from 'fs/promises';

/**
 * Creates a .trustlocal-backup copy of filePath before any mutation.
 * Returns the backup path.
 * Throws if the source file does not exist.
 */
export async function backupFile(filePath: string): Promise<string> {
  await access(filePath); // throws if missing — callers must check first
  const backupPath = `${filePath}.trustlocal-backup`;
  await copyFile(filePath, backupPath);
  return backupPath;
}
