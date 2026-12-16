import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AuthScreen from '../screens/AuthScreen';
import QRScannerScreen from '../screens/QRScannerScreen';
import TeacherLogin from '../screens/TeacherLogin';
import TeacherQR from '../screens/TeacherQR';
import TeacherHistoryScreen from '../screens/TeacherHistoryScreen';
import RegisterTeacher from '../screens/RegisterTeacher';
import FaceApp from '../screens/FaceDetection';
import SelectClass from '../screens/SelectClass';

const Stack = createNativeStackNavigator();

export default function AppNavigator() {
  return (
    <Stack.Navigator initialRouteName="Auth" screenOptions={{ animation: 'fade', headerShown: false }}>
      <Stack.Screen name="Auth" component={AuthScreen} />
      <Stack.Screen name="QRScanner" component={QRScannerScreen} />
      <Stack.Screen name="TeacherLogin" component={TeacherLogin} />
      <Stack.Screen name="RegisterTeacher" component={RegisterTeacher} />
      <Stack.Screen name="TeacherQR" component={TeacherQR} />
      <Stack.Screen name="AttendanceList" component={TeacherHistoryScreen} />
      <Stack.Screen name="Face" component={FaceApp} />
      <Stack.Screen name="SelectClass" component={SelectClass} />
    </Stack.Navigator>
  );
}
