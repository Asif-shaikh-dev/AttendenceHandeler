// The class teacher's page: everyone in the division, and fixes for fake or wrong registrations.
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import api from '../config/api';
import { yearLabel } from '../utils/classes';
import { plural } from '../utils/format';
import { useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useSave from '../hooks/useSave';
import { Button, Card, Choices, Empty, Field, LoadError, Loading, Pill, Press, Screen, Sheet, TopBar, Txt } from '../components/ui';

const asOptions = (values) => values.map((value) => ({ value, label: value }));
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

const CONFIRM = {
  'reset-face': {
    title: 'Reset the face?',
    text: 'Check who they are first. They must then register their face again.',
    button: 'Reset face',
  },
  'remove-account': {
    title: 'Remove the app account?',
    text: 'Use this for a fake registration. Attendance marked from that phone is lost, marks made by teachers stay, and the roll number can register again. This cannot be undone.',
    button: 'Remove account',
  },
  remove: {
    title: 'Remove this student?',
    text: 'They leave the class list and lose their app account. This cannot be undone.',
    button: 'Remove student',
  },
};

export default function ClassStudents() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { studentClass } = useRoute().params;
  const load = useCallback(
    async () => (await api.get('/teachers/students', { params: studentClass })).data, [studentClass]);
  const { data, error, reload } = useLoad(load);
  const [save, saving] = useSave();
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null); // { name, rollNo, subjects, student }; student is null for a new one
  const [confirm, setConfirm] = useState('');

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const close = () => { setForm(null); setConfirm(''); };
  const send = async (path, body) => {
    const worked = await save(() => api.post(`/teachers/students${path}`, { ...studentClass, ...body }));
    if (worked) close();
    reload(true);
  };
  const submit = () => {
    const { name, rollNo, subjects, student } = form;
    send(student ? '/update' : '', { name, rollNo, subjects });
  };
  const open = (student) => setForm({ name: student.name, rollNo: String(student.rollNo), subjects: student.subjects, student });

  const students = (data?.students || []).filter((s) =>
    !search.trim() || s.name.toLowerCase().includes(search.trim().toLowerCase()) || String(s.rollNo) === search.trim());
  const student = form?.student;
  const choices = [...new Set([...(data?.subjects || []), ...(form?.subjects || [])])];

  return (
    <Screen footer={<Button title="Add a student" icon="add" onPress={() => setForm({ name: '', rollNo: '', subjects: [], student: null })} />}>
      <TopBar onBack={() => navigation.goBack()} />
      <Txt kind="title">{yearLabel(studentClass)}, Division {studentClass.division}</Txt>
      <Txt color="muted" style={{ marginBottom: 18 }}>
        {data ? `${plural(data.students.length, 'student')}, ${data.students.filter((s) => s.email).length} with an app account` : ' '}
      </Txt>

      {error && !data ? (
        <LoadError message={error} onRetry={() => reload()} />
      ) : !data ? (
        <Loading rows={6} />
      ) : (
        <>
          <Field label="Find by name or roll number" value={search} onChangeText={setSearch} />
          {!students.length && <Empty icon="people-outline" title={search ? 'Nobody found' : 'No students yet'} />}
          {students.length > 0 && <Card>{students.map((s, i) => (
            <Press
              key={s.rollNo}
              onPress={() => open(s)}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10,
                borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
              }}
            >
              <Txt kind="strong" color="muted" style={{ width: 40 }}>{s.rollNo}</Txt>
              <View style={{ flex: 1 }}>
                <Txt kind="strong">{s.name}</Txt>
                <Txt kind="small" color="muted">{s.email || 'No app account'}</Txt>
              </View>
              {!s.onList ? <Pill text="Not on list" tone="absent" />
                : s.accountName && !same(s.accountName, s.name) && <Pill text="Other name" icon="alert-circle-outline" tone="partial" />}
            </Press>
          ))}</Card>}
        </>
      )}

      <Sheet
        open={Boolean(form)}
        title={confirm ? CONFIRM[confirm].title : student ? `Roll ${student.rollNo}` : 'Add a student'}
        text={confirm ? `${student.name}, roll ${student.rollNo}. ${CONFIRM[confirm].text}`
          : student?.email ? `App account: ${student.accountName}, ${student.email}`
            : student ? 'No app account yet.' : 'After this they can register in the app with this roll number.'}
        onClose={close}
      >
        {confirm ? (
          <>
            <Button title={CONFIRM[confirm].button} kind="danger" loading={saving} onPress={() => send(`/${confirm}`, { rollNo: student.rollNo })} />
            <Button title="Back" kind="plain" onPress={() => setConfirm('')} />
          </>
        ) : form && (
          <>
            {(!student || student.onList) && (
              <>
                <Field label="Full name" value={form.name} onChangeText={(name) => set({ name })} />
                {!student && <Field label="Roll number" value={form.rollNo} onChangeText={(rollNo) => set({ rollNo })} keyboardType="number-pad" />}
                {choices.length > 0 && (
                  <Choices
                    label="Subjects chosen at admission (none selected means all)"
                    options={asOptions(choices)}
                    value={form.subjects}
                    onChange={(x) => set({ subjects: form.subjects.includes(x) ? form.subjects.filter((y) => y !== x) : [...form.subjects, x] })}
                  />
                )}
                <Button title={student ? 'Save' : 'Add'} onPress={submit} loading={saving} disabled={!form.name.trim() || !form.rollNo.trim()} />
              </>
            )}
            {student?.email && <Button title="Reset face" icon="refresh" kind="plain" onPress={() => setConfirm('reset-face')} />}
            {student?.email && <Button title="Remove app account" icon="person-remove-outline" kind="danger" onPress={() => setConfirm('remove-account')} />}
            {student && <Button title="Remove from class" icon="trash-outline" kind="danger" onPress={() => setConfirm('remove')} />}
            <Button title="Close" kind="plain" onPress={close} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
