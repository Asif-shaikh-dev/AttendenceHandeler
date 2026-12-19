import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { errorMessage } from '../config/api';

// Loads data each time the screen is shown, and again every `every` ms.
// Wrap `load` in useCallback. Old data stays on screen while new data loads.
export default function useLoad(load, every) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const latest = useRef(0); // only the newest request may update the screen

  const run = useCallback(async (quiet) => {
    const id = ++latest.current;
    if (!quiet) setState((s) => ({ ...s, error: '', loading: true }));
    try {
      const data = await load();
      if (id === latest.current) setState({ data, error: '', loading: false });
    } catch (error) {
      if (id === latest.current) {
        setState((s) => ({ ...s, loading: false, error: quiet && s.data ? '' : errorMessage(error) }));
      }
    }
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      run();
      const timer = every && setInterval(() => run(true), every);
      return () => {
        latest.current += 1;
        clearInterval(timer);
      };
    }, [run, every])
  );

  return { ...state, reload: run };
}
