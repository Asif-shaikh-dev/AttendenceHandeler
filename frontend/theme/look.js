// Which look the app shows. The server names the college's look in every answer (see config/api.js).
// An HOD can choose another one for their own pages. Both are kept on the phone, so that the app
// opens in the right colours.
import { useSyncExternalStore } from 'react';
import { File, Paths } from 'expo-file-system';
import { DEFAULT_LOOK, LOOKS } from './themes';

const known = (name) => Object.hasOwn(LOOKS, name);

// One look, saved in `fileName`. `fallback` is what it is while nothing is saved.
const savedLook = (fileName, fallback) => {
  let current = fallback;
  try {
    const name = new File(Paths.document, fileName).textSync();
    if (known(name)) current = name;
  } catch {
    // nothing saved yet
  }
  const listeners = new Set();
  const subscribe = (tell) => {
    listeners.add(tell);
    return () => listeners.delete(tell);
  };
  return {
    use: () => useSyncExternalStore(subscribe, () => current),
    set: (name) => {
      if (name === current) return;
      current = name;
      listeners.forEach((tell) => tell());
      try {
        new File(Paths.document, fileName).writeSync(name);
      } catch {
        // Only the next start shows the old look for a moment.
      }
    },
  };
};

const college = savedLook('look.txt', DEFAULT_LOOK);
const own = savedLook('hod-look.txt', '');

export const useLook = college.use;
// Ignores names this version of the app does not have.
export const showLook = (name) => { if (name && known(name)) college.set(name); };

// The HOD's own choice: the name of a look, or '' to follow the college.
export const useOwnLook = own.use;
export const chooseOwnLook = own.set;
