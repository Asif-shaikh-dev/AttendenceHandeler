import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import AppNavigator from './navigation/AppNavigator';
import Toast from 'react-native-toast-message';
import AnimatedBubbles from './components/AnimatedBubbles'; 
import { LinearGradient } from 'expo-linear-gradient';
// import { THEME } from './screens/theme2';

export default function App() {
  return (
    <>
   
     
          <NavigationContainer>
            <AppNavigator />
          </NavigationContainer>
          <Toast />
 
      
    </>
  );
}


