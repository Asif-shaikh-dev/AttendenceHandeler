import React, { useState } from 'react';
import { View } from 'react-native';
import Toast from 'react-native-toast-message';
import { useNavigation } from '@react-navigation/native';
import api, { errorMessage } from '../config/api';
import { setSession } from '../utils/session';
import { Button, Field, LinkButton, Screen, Tabs, TopBar, Txt } from '../components/ui';

const ROLES = [
  { value: 'teacher', label: 'Teacher' }, { value: 'hod', label: 'HOD' }, { value: 'superadmin', label: 'Super admin' },
];
const HOME = { teacher: 'TeacherHome', hod: 'Hod', superadmin: 'SuperAdminHome' };

export default function TeacherLogin() {
  const navigation = useNavigation();
  const [role, setRole] = useState('teacher');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const login = async () => {
    if (!email.trim() || !password) {
      Toast.show({ type: 'error', text1: 'Enter your email and password' });
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post(role === 'teacher' ? '/teachers/login' : '/admin/login', { email, password, role });
      setSession({ role, token: data.token, user: data.teacher || data.user });
      navigation.reset({ index: 0, routes: [{ name: HOME[role] }] });
    } catch (error) {
      Toast.show({ type: 'error', text1: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <TopBar onBack={() => navigation.goBack()} />
      <Txt kind="display" style={{ marginTop: 20 }}>Staff</Txt>
      <Txt color="muted" style={{ marginBottom: 24 }}>Log in with your college email.</Txt>
      <View style={{ marginBottom: 24 }}><Tabs options={ROLES} value={role} onChange={setRole} /></View>
      <Field
        label="Email"
        placeholder="firstname.lastname@mce.com"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <Field
        label="Password"
        password
        value={password}
        onChangeText={setPassword}
        autoCapitalize="none"
        autoComplete="current-password"
        onSubmitEditing={login}
      />
      <Button title="Log in" onPress={login} loading={loading} style={{ marginTop: 8 }} />
      {role === 'teacher' && (
        <View style={{ alignItems: 'center', marginTop: 16 }}>
          <LinkButton title="New teacher? Register" onPress={() => navigation.navigate('RegisterTeacher')} disabled={loading} />
        </View>
      )}
    </Screen>
  );
}
