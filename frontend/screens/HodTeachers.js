import React, { useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useSave from '../hooks/useSave';
import { ROLES } from '../utils/roles';
import { Button, Empty, Enter, Field, IconButton, LoadError, Loading, Pill, Press, Screen, Sheet, Tabs, Txt } from '../components/ui';

const load = async () => (await api.get('/admin/teachers')).data;
const EMPTY = { name: '', email: '', password: '' };

export default function HodTeachers() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { data, error, reload } = useLoad(load);
  const [save, saving] = useSave();
  const [view, setView] = useState('own');
  const [form, setForm] = useState(null); // null when closed

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const add = async () => {
    let id;
    const added = await save(async () => {
      const reply = await api.post('/admin/teachers', form);
      id = reply.data.id;
      return reply;
    });
    if (!added) return;
    setForm(null);
    navigation.navigate('HodTeacher', { id }); // next, choose the classes
  };

  const own = data?.teachers.filter((t) => t.own || t.classes.length || t.roles?.length) || [];
  const classTeacherOf = (t) => (data?.classTeachers || []).filter((c) => c.teacherId === t.id);
  const shown = view === 'own' ? own : data?.teachers || [];

  return (
    <Screen inTabs>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 18 }}>
        <Txt kind="title" style={{ flex: 1 }}>Teachers</Txt>
        <IconButton icon="add" label="Add a teacher" onPress={() => setForm(EMPTY)} background={theme.primary} color={theme.onPrimary} />
      </View>
      <Tabs options={[{ value: 'own', label: 'My department' }, { value: 'all', label: 'All teachers' }]} value={view} onChange={setView} />

      <View style={{ marginTop: 10 }}>
        {error && !data ? (
          <LoadError message={error} onRetry={() => reload()} />
        ) : !data ? (
          <Loading rows={5} />
        ) : !shown.length ? (
          <Empty icon="person-add-outline" title="No teachers yet" text="Add a teacher, then choose their subjects, classes and roles.">
            <Button title="Add a teacher" icon="add" onPress={() => setForm(EMPTY)} />
          </Empty>
        ) : shown.map((t, i) => (
          <Enter key={t.id} order={i}>
            <Press
              onPress={() => navigation.navigate('HodTeacher', { id: t.id })}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14,
                borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
              }}
            >
              <View style={{ flex: 1 }}>
                <Txt kind="strong">{t.name}</Txt>
                <Txt kind="small" color="muted">
                  {t.classes.length
                    ? [...new Set(t.classes.map((c) => c.subject))]
                      .map((subject) => `${subject} (${t.classes.filter((c) => c.subject === subject).map((c) => `${c.year} ${c.division}`).join(', ')})`)
                      .join(', ')
                    : 'No classes in your department'}
                </Txt>
                {(t.roles?.length > 0 || classTeacherOf(t).length > 0) && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {classTeacherOf(t).map((c) => <Pill key={`${c.year}${c.division}`} text={`Class teacher ${c.year} ${c.division}`} tone="present" />)}
                    {t.roles.map((r) => <Pill key={r} text={ROLES[r]?.name || r} tone="primary" />)}
                  </View>
                )}
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.muted} />
            </Press>
          </Enter>
        ))}
      </View>

      <Sheet open={Boolean(form)} title="Add a teacher" text="Give them the email and password you enter here. You choose their classes next." onClose={() => setForm(null)}>
        {form && (
          <>
            <Field label="Full name" value={form.name} onChangeText={(name) => set({ name })} />
            <Field label="Email" placeholder="firstname.lastname@mce.com" value={form.email} onChangeText={(email) => set({ email })} keyboardType="email-address" autoCapitalize="none" />
            <Field label="Password (at least 8 characters)" password value={form.password} onChangeText={(password) => set({ password })} autoCapitalize="none" autoComplete="new-password" />
            <Button title="Add" onPress={add} loading={saving} disabled={!form.name.trim() || !form.email.trim() || form.password.length < 8} />
            <Button title="Cancel" kind="plain" onPress={() => setForm(null)} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
