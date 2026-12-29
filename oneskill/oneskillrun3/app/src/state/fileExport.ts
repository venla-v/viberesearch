import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Native: write to the cache directory and open the share sheet. */
export async function exportTextFile(filename: string, content: string, mimeType: string): Promise<void> {
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename });
  }
}
