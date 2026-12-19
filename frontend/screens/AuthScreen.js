import React, { useState } from 'react';
import { View } from 'react-native';
import Toast from 'react-native-toast-message';
import { useNavigation } from '@react-navigation/native';
import api, { errorMessage } from '../config/api';
import { setSession } from '../utils/session';
import { DEPARTMENTS, LEVELS, departmentsOf, useDepartments } from '../utils/classes';
import { Button, Choices, Enter, Field, LinkButton, Screen, Tabs, Txt } from '../components/ui';

const EMPTY = { name: '', email: '', password: '', rollNo: '', department: '', year: '', division: '' };
const asOptions = (values) => values.map((value) => ({ value, label: value }));

export default function AuthScreen() {
  const navigation = useNavigation();
  const [mode, setMode] = useState('login');
  const [level, setLevel] = useState('senior');
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const isRegister = mode === 'register';
  useDepartments(); // shows departments the super admin added

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const chooseLevel = (next) => {
    const departments = departmentsOf(next);
    setLevel(next);
    set({ department: departments.length === 1 ? departments[0] : '', year: '', division: '' });
  };

  const submit = async () => {
    const needed = isRegister ? Object.keys(EMPTY) : ['email', 'password'];
    if (needed.some((key) => !form[key].trim())) {
      return Toast.show({ type: 'error', text1: 'Please fill in everything' });
    }
    setLoading(true);
    try {
      if (isRegister) {
        await api.post('/students/register', form);
        Toast.show({ type: 'success', text1: 'You are registered. Now log in' });
        setMode('login');
      } else {
        const { data } = await api.post('/students/login', { email: form.email, password: form.password });
        setSession({ role: 'student', token: data.token, user: data.student });
        navigation.replace('Student');
      }
    } catch (error) {
      Toast.show({ type: 'error', text1: errorMessage(error) });
    } finally {
      setLoading(false);
    }
    return undefined;
  };

  return (
    <Screen>
      <View style={{ alignItems: 'flex-end' }}>
        <LinkButton title="Staff login" onPress={() => navigation.navigate('TeacherLogin')} disabled={loading} />
      </View>
      <Txt kind="display" style={{ marginTop: 28 }}>Attendify</Txt>
      <Txt color="muted" style={{ marginBottom: 26 }}>Mark your attendance and keep track of it.</Txt>

      <View style={{ marginBottom: 24 }}>
        <Tabs
          options={[{ value: 'login', label: 'Log in' }, { value: 'register', label: 'Register' }]}
          value={mode}
          onChange={setMode}
        />
      </View>

      {isRegister && (
        <Enter><Field label="Full name" value={form.name} onChangeText={(name) => set({ name })} autoComplete="name" /></Enter>
      )}
      <Field
        label="Email"
        value={form.email}
        onChangeText={(email) => set({ email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <Field
        label={isRegister ? 'Password (at least 8 characters)' : 'Password'}
        password
        value={form.password}
        onChangeText={(password) => set({ password })}
        autoCapitalize="none"
        autoComplete={isRegister ? 'new-password' : 'current-password'}
      />

      {isRegister && (
        <Enter order={1}>
          <Field label="Roll number" value={form.rollNo} onChangeText={(rollNo) => set({ rollNo })} keyboardType="number-pad" />
          <Choices
            label="Where do you study?"
            options={Object.keys(LEVELS).map((value) => ({ value, label: LEVELS[value].name }))}
            value={level}
            onChange={chooseLevel}
          />
          {level !== 'school' && (
            <Choices
              label="Department"
              options={departmentsOf(level).map((value) => ({ value, label: DEPARTMENTS[value].name }))}
              value={form.department}
              onChange={(department) => set({ department })}
            />
          )}
          <Choices label={LEVELS[level].yearWord} options={asOptions(LEVELS[level].years)} value={form.year} onChange={(year) => set({ year })} />
          <Choices
            label="Division"
            options={asOptions(LEVELS[level].divisions)}
            value={form.division}
            onChange={(division) => set({ division })}
          />
        </Enter>
      )}

      <Button title={isRegister ? 'Register' : 'Log in'} onPress={submit} loading={loading} style={{ marginTop: 8 }} />
    </Screen>
  );
}
