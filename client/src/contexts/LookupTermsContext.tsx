import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_LOOKUP_TERMS, type LookupTermsMap } from '@shared/types';
import { api } from '../services/api';

interface LookupTermsContextValue {
  terms: LookupTermsMap;
  refreshTerms: () => Promise<void>;
  setTermsDirect: (next: LookupTermsMap) => void;
}

const LookupTermsContext = createContext<LookupTermsContextValue>({
  terms: DEFAULT_LOOKUP_TERMS,
  refreshTerms: async () => {},
  setTermsDirect: () => {}
});

export function LookupTermsProvider({
  active,
  children
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  const [terms, setTerms] = useState<LookupTermsMap>(DEFAULT_LOOKUP_TERMS);

  const refreshTerms = useCallback(async () => {
    try {
      const next = await api.terms.list();
      if (next && Array.isArray(next.caseTypes)) {
        setTerms(next);
      }
    } catch {
      // Keep default fallback terms if endpoint isn't available yet
    }
  }, []);

  useEffect(() => {
    if (active) {
      void refreshTerms();
    } else {
      setTerms(DEFAULT_LOOKUP_TERMS);
    }
  }, [active, refreshTerms]);

  return (
    <LookupTermsContext.Provider value={{ terms, refreshTerms, setTermsDirect: setTerms }}>
      {children}
    </LookupTermsContext.Provider>
  );
}

export function useLookupTerms(): LookupTermsContextValue {
  return useContext(LookupTermsContext);
}
