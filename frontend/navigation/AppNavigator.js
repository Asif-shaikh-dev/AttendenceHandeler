import React from 'react';
import { Pressable } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT, forAdmin, forHod, forStudent, forTeacher, useTheme } from '../theme';
import AuthScreen from '../screens/AuthScreen';
import StudentHome from '../screens/StudentHome';
import StudentCalendar from '../screens/StudentCalendar';
import StudentProfile from '../screens/StudentProfile';
import StudentReport from '../screens/StudentReport';
import MarkAttendance from '../screens/MarkAttendance';
import FaceDetection from '../screens/FaceDetection';
import TeacherLogin from '../screens/TeacherLogin';
import RegisterTeacher from '../screens/RegisterTeacher';
import TeacherHome from '../screens/TeacherHome';
import TeacherSearch from '../screens/TeacherSearch';
import TeacherInsights from '../screens/TeacherInsights';
import TeacherStudent from '../screens/TeacherStudent';
import ClassAttendance from '../screens/ClassAttendance';
import ClassHistory from '../screens/ClassHistory';
import ClassStudents from '../screens/ClassStudents';
import SuperAdminHome from '../screens/SuperAdminHome';
import LoadTest from '../screens/LoadTest';
import HodOverview from '../screens/HodOverview';
import HodTeachers from '../screens/HodTeachers';
import HodTeacher from '../screens/HodTeacher';
import HodClassTeachers from '../screens/HodClassTeachers';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const tab = (icon) => ({
  tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? icon : `${icon}-outline`} size={23} color={color} />,
});

// The library's own button shows a dark circle on Android while it is pressed. This one does not.
const TabButton = ({ android_ripple, hoverEffect, pressOpacity, href, ...props }) => <Pressable {...props} />;

// A set of pages with the bar at the bottom: { Name: [component, icon] }
const makeTabs = (pages) => function Pages() {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        animation: 'shift',
        sceneStyle: { backgroundColor: theme.bg },
        tabBarButton: (props) => <TabButton {...props} />,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.muted,
        tabBarLabelStyle: { fontFamily: FONT.semibold, fontSize: 12, lineHeight: 16 },
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.border, height: 60 + bottom, paddingTop: 4 },
      }}
    >
      {Object.entries(pages).map(([name, [component, icon]]) => (
        <Tab.Screen key={name} name={name} component={component} options={tab(icon)} />
      ))}
    </Tab.Navigator>
  );
};

const StudentTabs = makeTabs({
  Home: [StudentHome, 'home'],
  Calendar: [StudentCalendar, 'calendar'],
  Report: [StudentReport, 'analytics'],
  Profile: [StudentProfile, 'person'],
});
const TeacherTabs = makeTabs({
  Classes: [TeacherHome, 'school'],
  Search: [TeacherSearch, 'search'],
  Overview: [TeacherInsights, 'stats-chart'],
});
const HodTabs = makeTabs({
  Attendance: [HodOverview, 'bar-chart'],
  Teachers: [HodTeachers, 'people'],
  'Class teachers': [HodClassTeachers, 'ribbon'],
});
const SuperAdminTabs = makeTabs({
  Departments: [SuperAdminHome, 'business'],
  'Load test': [LoadTest, 'speedometer'],
});

// Made once, outside the component: a new wrapper on every render would reset the screen.
const student = {
  Auth: forStudent(AuthScreen),
  Student: forStudent(StudentTabs),
  MarkAttendance: forStudent(MarkAttendance),
  Face: forStudent(FaceDetection),
};
const teacher = {
  TeacherLogin: forTeacher(TeacherLogin),
  RegisterTeacher: forTeacher(RegisterTeacher),
  Teacher: forTeacher(TeacherTabs),
  TeacherStudent: forTeacher(TeacherStudent),
  ClassAttendance: forTeacher(ClassAttendance),
  ClassHistory: forTeacher(ClassHistory),
  ClassStudents: forTeacher(ClassStudents),
};
const admin = {
  SuperAdminHome: forAdmin(SuperAdminTabs),
  Hod: forHod(HodTabs),
  HodTeacher: forHod(HodTeacher),
};

export default function AppNavigator() {
  return (
    <Stack.Navigator initialRouteName="Auth" screenOptions={{ animation: 'slide_from_right', headerShown: false }}>
      {Object.entries({ ...student, ...teacher, ...admin }).map(([name, component]) => (
        <Stack.Screen key={name} name={name} component={component} />
      ))}
    </Stack.Navigator>
  );
}
