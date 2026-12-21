import React, { createContext, useCallback, useContext } from 'react';
import {
  hasUserPermission,
  type DemoUser,
  type UserPermissionKey
} from '@shared/types';

interface CurrentUserContextValue {
  user: DemoUser | null;
  can: (permission: UserPermissionKey) => boolean;
}

const CurrentUserContext = createContext<CurrentUserContextValue>({
  user: null,
  can: () => true
});

export function CurrentUserProvider({
  user,
  children
}: {
  user: DemoUser | null;
  children: React.ReactNode;
}) {
  const can = useCallback(
    (permission: UserPermissionKey) => hasUserPermission(user, permission),
    [user]
  );

  return (
    <CurrentUserContext.Provider value={{ user, can }}>
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUser(): CurrentUserContextValue {
  return useContext(CurrentUserContext);
}
