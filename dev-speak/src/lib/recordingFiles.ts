import { Directory, File, Paths } from 'expo-file-system';

// Only the id is stored. iOS can change the app's folder path after an update, so a saved full path would break.
const folder = () => new Directory(Paths.document, 'recordings');
const fileFor = (id: string) => new File(folder(), `${id}.m4a`);

export async function saveRecordingFile(id: string, uri: string): Promise<void> {
  folder().create({ idempotent: true, intermediates: true });
  await new File(uri).copy(fileFor(id));
}

export async function openRecordingFile(id: string): Promise<string | null> {
  const file = fileFor(id);
  return file.exists ? file.uri : null;
}

export async function deleteRecordingFile(id: string): Promise<void> {
  const file = fileFor(id);
  if (file.exists) file.delete();
}
