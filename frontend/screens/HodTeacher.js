// One teacher, as the HOD sees them: which subjects they teach to which classes.
import React, { useState } from 'react';
import { View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import api from '../config/api';
import { levelOf, yearLabel } from '../utils/classes';
import { useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useSave from '../hooks/useSave';
import PasswordSheet from '../components/PasswordSheet';
import { Button, Choices, Empty, Enter, Field, IconButton, LoadError, Loading, Screen, Section, Sheet, TopBar, Txt } from '../components/ui';

const load = async () => (await api.get('/admin/teachers')).data;
const asOptions = (values) => values.map((value) => ({ value, label: value }));

export default function HodTeacher() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { id } = useRoute().params;
  const { data, error, reload } = useLoad(load);
  const [save, saving] = useSave();
  const [subject, setSubject] = useState('');
  const [year, setYear] = useState('');
  const [divisions, setDivisions] = useState([]);
  const [taking, setTaking] = useState(null); // the class being taken away
  const [step, setStep] = useState(''); // '' | 'password' | 'remove'

  const teacher = data?.teachers.find((t) => t.id === id);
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
  const subjects = [...new Set(data.teachers.flatMap((t) => t.classes.map((c) => c.subject)))].sort();

  const give = async () => {
    let worked = true;
    for (const division of divisions) {
      worked = (await save(() => api.post(`/admin/teachers/${id}/classes`, { subject, year, division }))) && worked;
    }
    if (worked) setDivisions([]);
    reload(true);
  };
  const take = async () => {
    const { subject: name, year: y, division } = taking;
    setTaking(null);
    await save(() => api.post(`/admin/teachers/${id}/classes/remove`, { subject: name, year: y, division }));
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

      <Section title="Teaches">
        {!teacher.classes.length && <Empty icon="school-outline" title="No classes yet" text="Give the first one below." />}
        {teacher.classes.map((c, i) => (
          <Enter
            key={`${c.subject}|${c.year}|${c.division}`}
            order={i}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
              borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
            }}
          >
            <View style={{ flex: 1 }}>
              <Txt kind="strong">{c.subject}</Txt>
              <Txt kind="small" color="muted">{label(c)}</Txt>
            </View>
            <IconButton icon="close" label={`Take away ${c.subject}, ${label(c)}`} onPress={() => setTaking(c)} />
          </Enter>
        ))}
      </Section>

      <Section title="Give a class">
        <Field label="Subject" value={subject} onChangeText={setSubject} autoCapitalize="words" maxLength={50} />
        {subjects.length > 0 && <Choices options={asOptions(subjects)} value={subject} onChange={setSubject} />}
        <Choices label={level.yearWord} options={asOptions(level.years)} value={year} onChange={setYear} />
        <Choices
          label="Divisions (you can choose more than one)"
          options={asOptions(level.divisions)}
          value={divisions}
          onChange={(d) => setDivisions((list) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d]))}
        />
        <Button title="Give this class" icon="add" onPress={give} loading={saving} disabled={!subject.trim() || !year || !divisions.length} />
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
