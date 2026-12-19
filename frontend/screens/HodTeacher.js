// One teacher, as the HOD sees them: their roles, and which subjects they teach to which classes.
// A teacher can teach many subjects, each in many divisions.
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { levelOf, yearLabel } from '../utils/classes';
import { ROLES } from '../utils/roles';
import { plural } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useSave from '../hooks/useSave';
import PasswordSheet from '../components/PasswordSheet';
import {
  Button, Choices, Empty, Enter, Field, IconButton, LoadError, Loading, Pill, Press, Screen, Section, Sheet, TopBar, Txt,
} from '../components/ui';

const load = async () => (await api.get('/admin/teachers')).data;
const asOptions = (values) => values.map((value) => ({ value, label: value }));
const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function RoleRow({ role, on, onPress }) {
  const theme = useTheme();
  const { name, text } = ROLES[role];
  return (
    <Press
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 8, borderRadius: RADIUS.medium,
        borderWidth: 1.5, borderColor: on ? theme.primary : theme.border, backgroundColor: on ? theme.primarySoft : theme.surface,
      }}
    >
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? theme.primary : theme.muted} />
      <View style={{ flex: 1 }}>
        <Txt kind="strong" color={on ? 'onPrimarySoft' : 'text'}>{name}</Txt>
        <Txt kind="small" color="muted">{text}</Txt>
      </View>
    </Press>
  );
}

export default function HodTeacher() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { id } = useRoute().params;
  const { data, error, reload } = useLoad(load);
  const [save, saving] = useSave();
  const [subjects, setSubjects] = useState([]); // chosen for "Give classes"
  const [extra, setExtra] = useState([]); // new subjects typed in, not yet taught by anyone
  const [newSubject, setNewSubject] = useState('');
  const [year, setYear] = useState('');
  const [divisions, setDivisions] = useState([]);
  const [roles, setRoles] = useState(null); // null until the teacher has loaded
  const [taking, setTaking] = useState(null); // the class being taken away
  const [step, setStep] = useState(''); // '' | 'password' | 'remove'

  const teacher = data?.teachers.find((t) => t.id === id);
  const savedRoles = teacher?.roles || [];
  useEffect(() => { if (teacher && roles === null) setRoles(savedRoles); }, [teacher, roles, savedRoles]);

  // The teacher's classes, one group per subject.
  const bySubject = useMemo(() => {
    const groups = new Map();
    for (const c of teacher?.classes || []) groups.set(c.subject, [...(groups.get(c.subject) || []), c]);
    return [...groups];
  }, [teacher]);

  if (!teacher) {
    return (
      <Screen>
        <TopBar onBack={() => navigation.goBack()} />
        {error ? <LoadError message={error} onRetry={() => reload()} />
          : data ? <Empty icon="person-outline" title="This teacher was removed" /> : <Loading rows={4} />}
      </Screen>
    );
  }

  const level = levelOf(data.department);
  const label = (c) => `${yearLabel({ department: data.department, year: c.year })}, Division ${c.division}`;
  const known = [...new Set(data.teachers.flatMap((t) => t.classes.map((c) => c.subject)))].sort();
  const options = [...known, ...extra.filter((e) => !known.some((k) => same(k, e)))];
  const count = subjects.length * divisions.length;
  const rolesChanged = roles !== null
    && (roles.length !== savedRoles.length || roles.some((r) => !savedRoles.includes(r)));

  const addSubject = () => {
    const name = newSubject.trim();
    if (!name) return;
    const existing = options.find((o) => same(o, name));
    if (!existing) setExtra((list) => [...list, name]);
    setSubjects((list) => (list.includes(existing || name) ? list : [...list, existing || name]));
    setNewSubject('');
  };
  const give = async () => {
    const worked = await save(() => api.post(`/admin/teachers/${id}/classes`, { subjects, year, divisions }));
    if (worked) {
      setSubjects([]);
      setDivisions([]);
    }
    reload(true);
  };
  const take = async () => {
    const { subject: name, year: y, division } = taking;
    setTaking(null);
    await save(() => api.post(`/admin/teachers/${id}/classes/remove`, { subject: name, year: y, division }));
    reload(true);
  };
  const saveRoles = async () => {
    await save(() => api.post(`/admin/teachers/${id}/roles`, { roles }));
    reload(true);
  };
  const remove = async () => {
    const removed = await save(() => api.delete(`/admin/teachers/${id}`));
    setStep('');
    if (removed) navigation.goBack();
  };

  return (
    <Screen>
      <TopBar onBack={() => navigation.goBack()} />
      <Txt kind="title">{teacher.name}</Txt>
      <Txt color="muted">{teacher.email}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        <Pill text={`${plural(bySubject.length, 'subject')}, ${teacher.classes.length} ${teacher.classes.length === 1 ? 'class' : 'classes'}`} icon="book-outline" />
        {savedRoles.map((r) => <Pill key={r} text={ROLES[r]?.name || r} tone="primary" />)}
        {data.classTeachers.filter((c) => c.teacherId === id).map((c) => (
          <Pill key={`${c.year}${c.division}`} text={`Class teacher, ${c.year} ${c.division}`} icon="ribbon-outline" tone="present" />
        ))}
      </View>

      <Section title="Roles">
        <Txt kind="small" color="muted" style={{ marginTop: -8, marginBottom: 10 }}>
          Choose any number. They apply to your department only. Class teachers are chosen under Class teachers.
        </Txt>
        {Object.keys(ROLES).map((role) => (
          <RoleRow key={role} role={role} on={Boolean(roles?.includes(role))} onPress={() => setRoles((list) => toggle(list || [], role))} />
        ))}
        <Button title="Save roles" icon="checkmark" onPress={saveRoles} loading={saving} disabled={!rolesChanged} style={{ marginTop: 4 }} />
      </Section>

      <Section title="Teaches">
        {!bySubject.length && <Empty icon="school-outline" title="No classes yet" text="Give the first ones below." />}
        {bySubject.map(([subject, list], g) => (
          <Enter
            key={subject}
            order={g}
            style={{ padding: 14, marginBottom: 10, borderRadius: RADIUS.medium, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <Txt kind="heading" style={{ flex: 1 }}>{subject}</Txt>
              <Txt kind="small" color="muted">{list.length} {list.length === 1 ? 'class' : 'classes'}</Txt>
            </View>
            {list.map((c, i) => (
              <View
                key={`${c.year}|${c.division}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4, borderTopWidth: i ? 1 : 0, borderTopColor: theme.border }}
              >
                <Txt style={{ flex: 1 }}>{label(c)}</Txt>
                <IconButton icon="close" label={`Take away ${c.subject}, ${label(c)}`} onPress={() => setTaking(c)} />
              </View>
            ))}
          </Enter>
        ))}
      </Section>

      <Section title="Give classes">
        <Choices
          label="Subjects (choose one or more)"
          options={asOptions(options)}
          value={subjects}
          onChange={(s) => setSubjects((list) => toggle(list, s))}
        />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field
              label="A subject not in the list"
              value={newSubject}
              onChangeText={setNewSubject}
              autoCapitalize="words"
              maxLength={50}
              onSubmitEditing={addSubject}
              returnKeyType="done"
            />
          </View>
          <View style={{ marginBottom: 20 }}>
            <IconButton icon="add" label="Add this subject" onPress={addSubject} disabled={!newSubject.trim()} background={theme.primary} color={theme.onPrimary} />
          </View>
        </View>
        <Choices label={level.yearWord} options={asOptions(level.years)} value={year} onChange={setYear} />
        <Choices
          label="Divisions (choose one or more)"
          options={asOptions(level.divisions)}
          value={divisions}
          onChange={(d) => setDivisions((list) => toggle(list, d))}
        />
        <Button
          title={count > 1 ? `Give ${count} classes` : 'Give this class'}
          icon="add"
          onPress={give}
          loading={saving}
          disabled={!subjects.length || !year || !divisions.length}
        />
        {count > 1 && (
          <Txt kind="small" color="muted" center style={{ marginTop: 8 }}>
            Every chosen subject in every chosen division. Classes the teacher already has are skipped.
          </Txt>
        )}
      </Section>

      {teacher.own && (
        <Section title="Account">
          <View style={{ gap: 10 }}>
            <Button title="Give a new password" icon="key-outline" kind="plain" onPress={() => setStep('password')} />
            <Button title="Remove this teacher" icon="trash-outline" kind="danger" onPress={() => setStep('remove')} />
          </View>
        </Section>
      )}

      <Sheet
        open={Boolean(taking)}
        title="Take this class away?"
        text={taking ? `${teacher.name} can no longer take attendance for ${taking.subject}, ${label(taking)}. Past attendance is kept.` : ''}
        onClose={() => setTaking(null)}
      >
        <Button title="Take away" kind="danger" onPress={take} />
        <Button title="Keep" kind="plain" onPress={() => setTaking(null)} />
      </Sheet>
      <Sheet
        open={step === 'remove'}
        title="Remove this teacher?"
        text={`${teacher.name} can no longer log in. This only works if they have not taken any lecture yet.`}
        onClose={() => setStep('')}
      >
        <Button title="Remove" kind="danger" onPress={remove} loading={saving} />
        <Button title="Keep" kind="plain" onPress={() => setStep('')} />
      </Sheet>
      <PasswordSheet
        person={step === 'password' ? teacher : null}
        saving={saving}
        onSave={(password) => save(() => api.post(`/admin/teachers/${id}/password`, { password }))}
        onClose={() => setStep('')}
      />
    </Screen>
  );
}
