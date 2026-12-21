/**
 * The session token in a browser: localStorage, under its own key so it is never
 * part of the JSON save or an export. The page's strict CSP keeps other scripts out.
 */

const TOKEN_KEY = 'devspeak.token';

export const readToken = async (): Promise<string | null> => localStorage.getItem(TOKEN_KEY);

export async function writeToken(token: string | null): Promise<void> {
  if (token === null) {
    localStorage.removeItem(TOKEN_KEY);
    return;
  }
  localStorage.setItem(TOKEN_KEY, token);
}
