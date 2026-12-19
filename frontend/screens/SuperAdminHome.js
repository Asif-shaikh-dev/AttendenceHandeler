import React, { useState } from 'react';
import { View } from 'react-native';
import api from '../config/api';
import { DEPARTMENTS } from '../utils/classes';
import { useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useSave from '../hooks/useSave';
import LogoutButton from '../components/LogoutButton';
import PasswordSheet from '../components/PasswordSheet';
import { Button, Choices, Empty, Enter, Field, LoadError, Loading, Press, Screen, Sheet, Txt } from '../components/ui';

const load = async () => (await api.get('/admin/hods')).data.hods;
const EMPTY = { name: '', email: '', password: '', department: '' };

export default function SuperAdminHome() {
  const theme = useTheme();
  const { data: hods, error, reload } = useLoad(load);
  const [save, saving] = useSave();
  const [form, setForm] = useState(null); // null when closed
  const [person, setPerson] = useState(null);
  const [step, setStep] = useState(''); // '' | 'password' | 'remove'

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const add = async () => {
    if (await save(() => api.post('/admin/hods', form))) {
      setForm(null);
      reload(true);
    }
  };
  const close = () => { setPerson(null); setStep(''); };
  const remove = async () => {
    await save(() => api.delete(`/admin/hods/${person._id}`));
    close();
    reload(true);
  };

  return (
    <Screen footer={<Button title="Add an HOD" icon="add" onPress={() => setForm(EMPTY)} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 }}>
        <View style={{ flex: 1 }}>
          <Txt kind="title">Super admin</Txt>
          <Txt color="muted">Heads of department</Txt>
        </View>
        <LogoutButton />
      </View>

      {error && !hods ? (
        <LoadError message={error} onRetry={() => reload()} />
      ) : !hods ? (
        <Loading rows={4} />
      ) : !hods.length ? (
        <Empty icon="person-add-outline" title="No HODs yet" text="Add one for each department. The HOD then adds the teachers." />
      ) : hods.map((hod, i) => (
        <Enter key={hod._id} order={i}>
          <Press
            onPress={() => setPerson(hod)}
            style={{ paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: theme.border }}
          >
            <Txt kind="strong">{hod.name}</Txt>
            <Txt kind="small" color="muted">{DEPARTMENTS[hod.department]?.name || hod.department}, {hod.email}</Txt>
          </Press>
        </Enter>
      ))}

      <Sheet open={Boolean(form)} title="Add an HOD" text="Give them the email and password you enter here." onClose={() => setForm(null)}>
        {form && (
          <>
            <Field label="Full name" value={form.name} onChangeText={(name) => set({ name })} />
            <Field label="Email" placeholder="firstname.lastname@mce.com" value={form.email} onChangeText={(email) => set({ email })} keyboardType="email-address" autoCapitalize="none" />
            <Field label="Password (at least 8 characters)" password value={form.password} onChangeText={(password) => set({ password })} autoCapitalize="none" autoComplete="new-password" />
            <Choices
              label="Department"
              options={Object.keys(DEPARTMENTS).map((value) => ({ value, label: DEPARTMENTS[value].name }))}
              value={form.department}
              onChange={(department) => set({ department })}
            />
            <Button title="Add" onPress={add} loading={saving} disabled={!form.name.trim() || !form.email.trim() || form.password.length < 8 || !form.department} />
            <Button title="Cancel" kind="plain" onPress={() => setForm(null)} />
          </>
        )}
      </Sheet>

      <Sheet
        open={Boolean(person) && step !== 'password'}
        title={step === 'remove' ? 'Remove this HOD?' : person?.name}
        text={step === 'remove' ? `${person?.name} can no longer log in. Their teachers and classes stay.` : person?.email}
        onClose={close}
      >
        {step === 'remove' ? (
          <Button title="Remove" kind="danger" onPress={remove} loading={saving} />
        ) : (
          <>
            <Button title="Give a new password" icon="key-outline" kind="soft" onPress={() => setStep('password')} />
            <Button title="Remove this HOD" icon="trash-outline" kind="danger" onPress={() => setStep('remove')} />
          </>
        )}
        <Button title="Close" kind="plain" onPress={close} />
      </Sheet>
      <PasswordSheet
        person={step === 'password' ? person : null}
        saving={saving}
        onSave={(password) => save(() => api.post(`/admin/hods/${person._id}/password`, { password }))}
        onClose={close}
      />
    </Screen>
  );
}
