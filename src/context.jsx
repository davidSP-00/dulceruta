import { createContext, useContext, useState, useCallback, useRef } from 'react';

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export function useToast() {
  const [t, setT] = useState(null);
  const timer = useRef();
  const toast = useCallback((msg, bad = false) => {
    setT({ msg, bad });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setT(null), 2800);
  }, []);
  return [t, toast];
}
