// Find a student by roll number or name, in the classes this teacher teaches or manages.
// A teacher with a department role (for example attendance coordinator) can find anyone in that department.
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api, { errorMessage } from '../config/api';
import { DEPARTMENTS, yearLabel } from '../utils/classes';
import { plural } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import { Choices, Empty, Enter, Field, LinkButton, Loading, Pill, Press, Screen, Section, Tabs, Txt } from '../components/ui';

const WAIT_MS = 350;
const REASON = { teaches: null, classTeacher: 'Your class', role: 'Department' };

// Students opened recently, kept while the app is open.
const recent = [];
const remember = (s) => {
  const i = recent.findIndex((r) => r.key === s.key);
  if (i >= 0) recent.splice(i, 1);
  recent.unshift(s);
  recent.splice(6);
};

const keyOf = (s) => `${s.department}|${s.year}|${s.division}|${s.rollNo}`;
const classOf = (s) => `${yearLabel(s)} ${s.division}`;

function Result({ student, order, onPress }) {
  const theme = useTheme();
  return (
    <Enter order={order}>
      <Press
        onPress={onPress}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, marginBottom: 10,
          borderRadius: RADIUS.medium, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
        }}
      >
        <View
          style={{
            width: 52, height: 52, borderRadius: RADIUS.small, alignItems: 'center', justifyContent: 'center',
            backgroundColor: theme.primarySoft,
          }}
        >
          <Txt kind="small" color="onPrimarySoft" style={{ fontSize: 10 }}>ROLL</Txt>
          <Txt kind="heading" color="onPrimarySoft">{student.rollNo}</Txt>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt kind="strong" numberOfLines={1}>{student.name}</Txt>
          <Txt kind="small" color="muted">{yearLabel(student)}, Division {student.division}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            {!student.hasAccount && <Pill text="No app account" tone="partial" />}
            {student.onList === false && <Pill text="Not on list" tone="absent" />}
            {REASON[student.reason] && <Pill text={REASON[student.reason]} tone="primary" />}
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.muted} />
      </Press>
    </Enter>
  );
}

export default function TeacherSearch() {
  const navigation = useNavigation();
  const [by, setBy] = useState('roll');
  const [query, setQuery] = useState('');
  const [state, setState] = useState({ results: null, error: '', loading: false, departments: [] });
  const [shownClass, setShownClass] = useState('all');
  const latest = useRef(0);

  const q = query.trim();
  const ready = by === 'roll' ? /^\d+$/.test(q) : q.length >= 2;

  // Searches a moment after typing stops. Only the newest answer is shown.
  useEffect(() => {
    if (!ready) {
      latest.current += 1;
      setState((s) => ({ ...s, results: null, error: '', loading: false }));
      return undefined;
    }
    const id = ++latest.current;
    setState((s) => ({ ...s, loading: true, error: '' }));
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/teachers/search', { params: { q } });
        if (id === latest.current) setState({ results: data.results, departments: data.departments, error: '', loading: false });
      } catch (error) {
        if (id === latest.current) setState((s) => ({ ...s, results: null, error: errorMessage(error), loading: false }));
      }
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [q, ready]);

  useEffect(() => setShownClass('all'), [q]);

  const open = (student) => {
    const entry = { ...student, key: keyOf(student) };
    remember(entry);
    navigation.navigate('TeacherStudent', { student: entry });
  };

  const results = state.results || [];
  const classes = [...new Set(results.map(classOf))];
  const shown = results.filter((s) => shownClass === 'all' || classOf(s) === shownClass);

  return (
    <Screen inTabs>
      <Txt kind="title">Find a student</Txt>
      <Txt color="muted" style={{ marginBottom: 18 }}>
        {state.departments.length
          ? `In your classes and in all of ${state.departments.map((d) => DEPARTMENTS[d]?.name || d).join(', ')}.`
          : 'In the classes you teach and the classes you manage.'}
      </Txt>

      <Tabs
        options={[{ value: 'roll', label: 'Roll number' }, { value: 'name', label: 'Name' }]}
        value={by}
        onChange={(value) => { setBy(value); setQuery(''); }}
      />
      <View style={{ marginTop: 14 }}>
        <Field
          key={by}
          label={by === 'roll' ? 'Roll number' : 'Name (at least 2 letters)'}
          placeholder={by === 'roll' ? 'e.g. 12' : 'e.g. Priya'}
          value={query}
          onChangeText={(text) => setQuery(by === 'roll' ? text.replace(/\D/g, '') : text)}
          keyboardType={by === 'roll' ? 'number-pad' : 'default'}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="search"
          maxLength={by === 'roll' ? 6 : 60}
        />
      </View>

      {!ready ? (
        recent.length > 0 ? (
          <Section title="Opened recently">
            {recent.map((s, i) => <Result key={s.key} student={s} order={i} onPress={() => open(s)} />)}
          </Section>
        ) : (
          <Empty
            icon="search-outline"
            title="Type a roll number"
            text="Roll numbers repeat in every division, so you see each class where it is found. Tap a student to see their attendance."
          />
        )
      ) : state.loading && !state.results ? (
        <Loading rows={3} height={80} />
      ) : state.error ? (
        <Empty icon="cloud-offline-outline" title="Could not search" text={state.error} />
      ) : !results.length ? (
        <Empty
          icon="person-outline"
          title="Nobody found"
          text={by === 'roll' ? `No roll number ${q} in your classes.` : `No name with "${q}" in your classes.`}
        />
      ) : (
        <View style={{ opacity: state.loading ? 0.6 : 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Txt kind="small" color="muted">{plural(results.length, 'student')} found</Txt>
            {shownClass !== 'all' && <LinkButton title="Show all" onPress={() => setShownClass('all')} />}
          </View>
          {classes.length > 1 && (
            <Choices
              options={[{ value: 'all', label: 'All classes' }, ...classes.map((c) => ({ value: c, label: c }))]}
              value={shownClass}
              onChange={setShownClass}
            />
          )}
          {shown.map((s, i) => <Result key={keyOf(s)} student={s} order={i} onPress={() => open(s)} />)}
        </View>
      )}
    </Screen>
  );
}
