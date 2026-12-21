import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';

/**
 * The session token on a phone: in the device's secure store, never in the
 * JSON save. The web version has its own file.
 */

const TOKEN_KEY = 'devspeak.token';

export const readToken = (): Promise<string | null> => getItemAsync(TOKEN_KEY);

export async function writeToken(token: string | null): Promise<void> {
  if (token === null) {
    await deleteItemAsync(TOKEN_KEY);
    return;
  }
  await setItemAsync(TOKEN_KEY, token);
}
