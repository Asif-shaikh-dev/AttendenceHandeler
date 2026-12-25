// Which look the app shows. The server names it in every answer (see config/api.js), and it is
// kept on the phone so that the app opens in the right colours.
import { useSyncExternalStore } from 'react';
import { File, Paths } from 'expo-file-system';
import { DEFAULT_LOOK, LOOKS } from './themes';

const known = (name) => Object.hasOwn(LOOKS, name);

const readSaved = () => {
  try {
    const name = new File(Paths.document, 'look.txt').textSync();
    return known(name) ? name : DEFAULT_LOOK;
  } catch {
    return DEFAULT_LOOK; // nothing saved yet
  }
};

let current = readSaved();
const listeners = new Set();

// Ignores names this version of the app does not have.
export const showLook = (name) => {
  if (!name || name === current || !known(name)) return;
  current = name;
  listeners.forEach((tell) => tell());
  try {
    new File(Paths.document, 'look.txt').writeSync(name);
  } catch {
    // Only the first moment of the next start shows the old look.
  }
};

const subscribe = (tell) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
};

export const useLook = () => useSyncExternalStore(subscribe, () => current);
