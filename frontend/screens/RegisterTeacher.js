import React, { useState } from 'react';
import Toast from 'react-native-toast-message';
import { useNavigation } from '@react-navigation/native';
import api, { errorMessage } from '../config/api';
import { DEPARTMENTS, levelOf, useDepartments } from '../utils/classes';
import { Button, Choices, Field, Screen, TopBar, Txt } from '../components/ui';

const EMPTY = { name: '', email: '', password: '', teacherId: '', registrationCode: '', department: '', year: '', subject: '' };

export default function RegisterTeacher() {
  const navigation = useNavigation();
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  useDepartments(); // shows departments the super admin added

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));

  const register = async () => {
    if (Object.values(form).some((value) => !value.trim())) {
      Toast.show({ type: 'error', text1: 'Please fill in everything' });
      return;
    }
    setLoading(true);
    try {
      await api.post('/teachers/register', form);
      Toast.show({ type: 'success', text1: 'You are registered. Now log in' });
      navigation.goBack();
    } catch (error) {
      Toast.show({ type: 'error', text1: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  };

  const level = levelOf(form.department);
  return (
    <Screen>
      <TopBar onBack={() => navigation.goBack()} />
      <Txt kind="title">New teacher</Txt>
      <Txt color="muted" style={{ marginBottom: 24 }}>You need the registration code from the college.</Txt>

      <Field label="Full name" value={form.name} onChangeText={(name) => set({ name })} autoComplete="name" />
      <Field
        label="College email"
        placeholder="firstname.lastname@mce.com"
        value={form.email}
        onChangeText={(email) => set({ email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <Field
        label="Password (at least 8 characters)"
        password
        value={form.password}
        onChangeText={(password) => set({ password })}
        autoCapitalize="none"
        autoComplete="new-password"
      />
      <Field label="Teacher ID" value={form.teacherId} onChangeText={(teacherId) => set({ teacherId })} />
      <Field
        label="Registration code"
        password
        value={form.registrationCode}
        onChangeText={(registrationCode) => set({ registrationCode })}
        autoCapitalize="none"
        autoComplete="off"
      />
      <Choices
        label="Department"
        options={Object.keys(DEPARTMENTS).map((value) => ({ value, label: DEPARTMENTS[value].name }))}
        value={form.department}
        onChange={(department) => set({ department, year: '' })}
      />
      {form.department ? (
        <Choices
          label={level.yearWord}
          options={level.years.map((value) => ({ value, label: value }))}
          value={form.year}
          onChange={(year) => set({ year })}
        />
      ) : null}
      <Field label="Main subject" value={form.subject} onChangeText={(subject) => set({ subject })} autoCapitalize="words" maxLength={50} />
      <Button title="Register" onPress={register} loading={loading} style={{ marginTop: 8 }} />
    </Screen>
  );
}
