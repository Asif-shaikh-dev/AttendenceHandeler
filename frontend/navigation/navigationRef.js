import { createNavigationContainerRef } from '@react-navigation/native';
import { setSession } from '../utils/session';

export const navigationRef = createNavigationContainerRef();

export const logout = () => {
  setSession(null);
  if (navigationRef.isReady()) {
    navigationRef.reset({ index: 0, routes: [{ name: 'Auth' }] });
  }
};
