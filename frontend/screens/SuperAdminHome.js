// The super admin's page: every department with its attendance and its HOD. The super admin adds departments,
// adds HODs, and can rename, give a new password to, or remove an HOD.
// The look of the app for the whole college is chosen here too.
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { DEPARTMENTS, LEVELS, useDepartments, yearLabel } from '../utils/classes';
import { plural } from '../utils/format';
import { useTheme } from '../theme';
import { useLook } from '../theme/look';
import { LOOKS } from '../theme/themes';
import useLoad from '../hooks/useLoad';
import useSave from '../hooks/useSave';
import LogoutButton from '../components/LogoutButton';
import LookSheet, { LookPreview } from '../components/LookSheet';
import PasswordSheet from '../components/PasswordSheet';
import {
  Button, Choices, Empty, Enter, Field, IconButton, LoadError, Loading, Meter, Pill, Press, Screen, Sheet, Tabs, Txt,
} from '../components/ui';

const load = async () => (await api.get('/admin/hods')).data.hods;
const PERIODS = [{ value: 'year', label: 'This year' }, { value: 30, label: '30 days' }, { value: 7, label: '7 days' }];
const SMALL = { flex: 1, minHeight: 44, paddingVertical: 8 }; // the buttons at the bottom
const EMPTY_HOD = { name: '', email: '', password: '', department: '' };
const EMPTY_DEPARTMENT = { name: '', level: 'senior' };

const belowText = ({ below, students }) => (below
  ? `${below} of ${plural(students, 'student')} below 75%`
  : `All ${plural(students, 'student')} at 75% or more`);

// Percentage, bar and how many students are below 75%, for a department or one class.
function Attendance({ title, kind = 'strong', row }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Txt kind="strong" style={{ flex: 1 }}>{title}</Txt>
        <Txt kind={kind}>{row.percentage === null ? '--' : `${row.percentage}%`}</Txt>
      </View>
      {row.percentage === null ? (
        <Txt kind="small" color="muted">{plural(row.lectures, 'lecture')}, but no students on the class list</Txt>
      ) : (
        <>
          <Meter percentage={row.percentage} height={6} />
          <Txt kind="small" color="muted">{belowText(row)}, {plural(row.lectures, 'lecture')}</Txt>
        </>
      )}
    </View>
  );
}

export default function SuperAdminHome() {
  const theme = useTheme();
  const look = useLook();
  const [choosingLook, setChoosingLook] = useState(false);
  const { data: hods, error, reload } = useLoad(load);
  const [period, setPeriod] = useState('year');
  const loadAttendance = useCallback(async () => {
    const { departments } = (await api.get('/admin/attendance', { params: period === 'year' ? {} : { days: period } })).data;
    return { period, rows: Object.fromEntries(departments.map((d) => [d.department, d])) };
  }, [period]);
  const attendance = useLoad(loadAttendance);
  const shown = attendance.data?.period === period ? attendance.data.rows : null; // not the previous period's numbers
  const [classesOf, setClassesOf] = useState(null); // department code
  const [, reloadDepartments] = useDepartments();
  const [save, saving] = useSave();
  const [hodForm, setHodForm] = useState(null); // null when closed
  const [departmentForm, setDepartmentForm] = useState(null);
  const [person, setPerson] = useState(null); // the HOD being looked at
  const [newName, setNewName] = useState('');
  const [step, setStep] = useState(''); // '' | 'password' | 'remove'
  const [removing, setRemoving] = useState(null); // department code

  const setHod = (changes) => setHodForm((f) => ({ ...f, ...changes }));
  const setDepartment = (changes) => setDepartmentForm((f) => ({ ...f, ...changes }));

  const addHod = async () => {
    if (await save(() => api.post('/admin/hods', hodForm))) {
      setHodForm(null);
      reload(true);
    }
  };
  const addDepartment = async () => {
    if (await save(() => api.post('/admin/departments', departmentForm))) {
      setDepartmentForm(null);
      await reloadDepartments();
    }
  };
  const removeDepartment = async () => {
    const code = removing;
    setRemoving(null);
    if (await save(() => api.delete(`/admin/departments/${code}`))) await reloadDepartments();
  };

  const open = (hod) => { setPerson(hod); setNewName(hod.name); };
  const close = () => { setPerson(null); setStep(''); };
  const rename = async () => {
    if (await save(() => api.post(`/admin/hods/${person._id}`, { name: newName }))) {
      close();
      reload(true);
    }
  };
  const remove = async () => {
    await save(() => api.delete(`/admin/hods/${person._id}`));
    close();
    reload(true);
  };

  const codes = Object.keys(DEPARTMENTS);
  const nameOf = (code) => DEPARTMENTS[code]?.name || code;

  return (
    <Screen
      inTabs
      footer={(
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Department" icon="add" kind="soft" onPress={() => setDepartmentForm(EMPTY_DEPARTMENT)} style={SMALL} />
          <Button title="HOD" icon="add" onPress={() => setHodForm(EMPTY_HOD)} style={SMALL} />
        </View>
      )}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 }}>
        <View style={{ flex: 1 }}>
          <Txt kind="title">Super admin</Txt>
          <Txt color="muted">Attendance and HODs of each department</Txt>
        </View>
        <LogoutButton />
      </View>

      <Press
        onPress={() => setChoosingLook(true)}
        accessibilityLabel={`Look of the app, ${LOOKS[look].name}. Change`}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginBottom: 24,
          borderRadius: theme.radius.large, backgroundColor: theme.hero,
        }}
      >
        <LookPreview name={look} size={0.9} />
        <View style={{ flex: 1 }}>
          <Txt kind="small" color="onHeroMuted">Look of the app</Txt>
          <Txt kind="heading" color="onHero">{LOOKS[look].name}</Txt>
          <Txt kind="small" color="onHeroMuted">Tap to change it for everyone</Txt>
        </View>
        <Ionicons name="color-palette" size={24} color={theme.heroFill} />
      </Press>
      <LookSheet open={choosingLook} onClose={() => setChoosingLook(false)} />

      <Txt kind="heading" accessibilityRole="header" style={{ marginBottom: 12 }}>Departments</Txt>
      <Tabs options={PERIODS} value={period} onChange={setPeriod} />
      <View style={{ height: 14 }} />
      {attendance.error && !shown ? (
        <View style={{ marginBottom: 14 }}><LoadError message={attendance.error} onRetry={() => attendance.reload()} /></View>
      ) : null}

      {error && !hods ? (
        <LoadError message={error} onRetry={() => reload()} />
      ) : !hods ? (
        <Loading rows={4} />
      ) : codes.map((code, i) => {
        const list = hods.filter((h) => h.department === code);
        const custom = DEPARTMENTS[code]?.builtIn === false;
        return (
          <Enter
            key={code}
            order={i}
            style={{
              marginBottom: 12, padding: 16, borderRadius: theme.radius.medium,
              ...theme.card,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Txt kind="heading">{nameOf(code)}</Txt>
                <Txt kind="small" color="muted">{LEVELS[DEPARTMENTS[code].level]?.name}</Txt>
              </View>
              {custom && !list.length && (
                <IconButton icon="trash-outline" label={`Remove ${nameOf(code)}`} onPress={() => setRemoving(code)} />
              )}
            </View>
            {shown?.[code]?.lectures ? (
              <Press
                onPress={() => setClassesOf(code)}
                accessibilityLabel={`Attendance of ${nameOf(code)}, ${shown[code].percentage ?? 'no'} percent. Show each class`}
                style={{ marginTop: 12 }}
              >
                <Attendance title="Attendance" kind="title" row={shown[code]} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 }}>
                  <Txt kind="small" color="primary">See each class</Txt>
                  <Ionicons name="chevron-forward" size={14} color={theme.primary} />
                </View>
              </Press>
            ) : (
              <Txt kind="small" color="muted" style={{ marginTop: 12 }}>
                {shown ? 'No lectures in this period' : attendance.error ? 'Attendance could not be loaded' : 'Loading attendance...'}
              </Txt>
            )}
            <Txt kind="small" color="muted" style={{ marginTop: 14, marginBottom: 4 }}>HOD</Txt>
            {list.length ? list.map((hod) => (
              <Press
                key={hod._id}
                onPress={() => open(hod)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}
              >
                <Ionicons name="person-circle-outline" size={30} color={theme.primary} />
                <View style={{ flex: 1 }}>
                  <Txt kind="strong">{hod.name}</Txt>
                  <Txt kind="small" color="muted">{hod.email}</Txt>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.muted} />
              </Press>
            )) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pill text="No HOD yet" tone="partial" />
                <View style={{ flex: 1 }} />
                <Button title="Add HOD" icon="add" kind="soft" onPress={() => setHodForm({ ...EMPTY_HOD, department: code })} />
              </View>
            )}
          </Enter>
        );
      })}
      {hods && !codes.length && <Empty icon="business-outline" title="No departments" text="Add a department first." />}

      <Sheet
        open={Boolean(classesOf)}
        title={classesOf ? nameOf(classesOf) : ''}
        text={`Attendance of each class, lowest first. ${PERIODS.find((p) => p.value === period).label}.`}
        onClose={() => setClassesOf(null)}
      >
        {(shown?.[classesOf]?.classes || []).map((row) => (
          <View key={`${row.year} ${row.division}`} style={{ paddingVertical: 8 }}>
            <Attendance title={`${yearLabel({ department: classesOf, year: row.year })}, Division ${row.division}`} row={row} />
          </View>
        ))}
        <Button title="Close" kind="plain" onPress={() => setClassesOf(null)} />
      </Sheet>

      <Sheet open={Boolean(departmentForm)} title="Add a department" onClose={() => setDepartmentForm(null)}>
        {departmentForm && (
          <>
            <Field label="Department name" placeholder="e.g. BSc IT" value={departmentForm.name} onChangeText={(name) => setDepartment({ name })} autoCapitalize="words" maxLength={40} />
            <Choices
              label="Type (decides the years and divisions)"
              options={Object.keys(LEVELS).map((value) => ({ value, label: LEVELS[value].name }))}
              value={departmentForm.level}
              onChange={(level) => setDepartment({ level })}
            />
            <Txt kind="small" color="muted">
              {LEVELS[departmentForm.level].yearWord}s {LEVELS[departmentForm.level].years.join(', ')}; divisions {LEVELS[departmentForm.level].divisions.join(', ')}.
            </Txt>
            <Button title="Add department" onPress={addDepartment} loading={saving} disabled={!departmentForm.name.trim()} />
            <Button title="Cancel" kind="plain" onPress={() => setDepartmentForm(null)} />
          </>
        )}
      </Sheet>

      <Sheet open={Boolean(hodForm)} title="Add an HOD" text="Give them the email and password you enter here." onClose={() => setHodForm(null)}>
        {hodForm && (
          <>
            <Field label="Full name" value={hodForm.name} onChangeText={(name) => setHod({ name })} />
            <Field label="Email" placeholder="firstname.lastname@mce.com" value={hodForm.email} onChangeText={(email) => setHod({ email })} keyboardType="email-address" autoCapitalize="none" />
            <Field label="Password (at least 8 characters)" password value={hodForm.password} onChangeText={(password) => setHod({ password })} autoCapitalize="none" autoComplete="new-password" />
            <Choices
              label="Department"
              options={codes.map((value) => ({ value, label: nameOf(value) }))}
              value={hodForm.department}
              onChange={(department) => setHod({ department })}
            />
            <Button title="Add" onPress={addHod} loading={saving} disabled={!hodForm.name.trim() || !hodForm.email.trim() || hodForm.password.length < 8 || !hodForm.department} />
            <Button title="Cancel" kind="plain" onPress={() => setHodForm(null)} />
          </>
        )}
      </Sheet>

      <Sheet
        open={Boolean(person) && step !== 'password'}
        title={step === 'remove' ? 'Remove this HOD?' : 'HOD'}
        text={!person ? '' : step === 'remove'
          ? `${person.name} can no longer log in. Their teachers and classes stay.`
          : `${nameOf(person.department)}, ${person.email}`}
        onClose={close}
      >
        {step === 'remove' ? (
          <Button title="Remove" kind="danger" onPress={remove} loading={saving} />
        ) : person && (
          <>
            <Field label="Name" value={newName} onChangeText={setNewName} />
            <Button title="Save name" icon="checkmark" onPress={rename} loading={saving} disabled={!newName.trim() || newName.trim() === person.name} />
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

      <Sheet
        open={Boolean(removing)}
        title="Remove this department?"
        text={removing ? `${nameOf(removing)} disappears from every list. This only works while nobody uses it.` : ''}
        onClose={() => setRemoving(null)}
      >
        <Button title="Remove" kind="danger" onPress={removeDepartment} />
        <Button title="Keep" kind="plain" onPress={() => setRemoving(null)} />
      </Sheet>
    </Screen>
  );
}
