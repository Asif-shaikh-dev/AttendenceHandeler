import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import {
  useFonts, Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold,
} from '@expo-google-fonts/figtree';
import * as SplashScreen from 'expo-splash-screen';
import Intro from './components/Intro';
import AppNavigator from './navigation/AppNavigator';
import { navigationRef } from './navigation/navigationRef';

// The splash screen stays until the opening animation takes over from it.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [loaded, failed] = useFonts({ Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold });
  if (!loaded && !failed) return null; // a moment, while the app starts

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <NavigationContainer ref={navigationRef}>
          <AppNavigator />
        </NavigationContainer>
        <Toast topOffset={56} />
        <Intro />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
