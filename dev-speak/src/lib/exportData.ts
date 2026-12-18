import { Share } from 'react-native';

/** Android and iOS: the share sheet lets the user save the text to Files, Drive or a chat. */
export async function exportData(fileName: string, json: string): Promise<void> {
  await Share.share({ title: fileName, message: json });
}
