// The super admin's load test: many made-up students send a photo to the face servers at once,
// to show how the servers share the work. Nothing is saved.
import React, { useCallback, useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import api from '../config/api';
import { plural } from '../utils/format';
import { FONT, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useSave from '../hooks/useSave';
import { Button, IconButton, LoadError, Pill, Screen, Section, Txt } from '../components/ui';

const MAX_STUDENTS = 500;
const MAX_AT_ONCE = 100;

const load = async () => (await api.get('/admin/load-test')).data.test;
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;

// A number that can be typed, or changed with the minus and plus buttons.
function NumberPicker({ label, value, onChange, step, max, disabled }) {
  const theme = useTheme();
  const number = Number(value) || 0;
  const change = (by) => onChange(String(Math.min(max, Math.max(1, by > 0 && number === 1 ? by : number + by))));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <Txt kind="strong">{label}</Txt>
        <Txt kind="small" color="muted">1 to {max}</Txt>
      </View>
      <IconButton icon="remove" label={`Fewer: ${label}`} onPress={() => change(-step)} disabled={disabled || number <= 1} />
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, 3))}
        editable={!disabled}
        keyboardType="number-pad"
        selectTextOnFocus
        style={{
          width: 64, height: 44, padding: 0, textAlign: 'center', color: theme.text, fontFamily: FONT.semibold, fontSize: 18,
          backgroundColor: theme.sunken, borderRadius: theme.radius.small,
        }}
      />
      <IconButton icon="add" label={`More: ${label}`} onPress={() => change(step)} disabled={disabled || number >= max} />
    </View>
  );
}

function Bar({ part, color }) {
  const theme = useTheme();
  const width = useSharedValue(0);
  useEffect(() => { width.value = withTiming(part * 100, { duration: 300 }); }, [part, width]);
  const fill = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  return (
    <View style={{ height: 12, borderRadius: 6, backgroundColor: theme.sunken, overflow: 'hidden' }}>
      <Animated.View style={[{ height: 12, borderRadius: 6, backgroundColor: color || theme.primary }, fill]} />
    </View>
  );
}

const Figure = ({ value, label }) => (
  <View style={{ width: '50%', paddingVertical: 8 }}>
    <Txt kind="title">{value}</Txt>
    <Txt kind="small" color="muted">{label}</Txt>
  </View>
);

// Even: every server is within 10 points of an equal share.
const sharing = (servers, done) => {
  const real = servers.filter((s) => /^\d+$/.test(s.name));
  if (real.length < 2) return { text: 'Only one server answered', tone: 'partial' };
  const even = real.every((s) => Math.abs(s.requests / done - 1 / real.length) <= 0.1);
  return even
    ? { text: 'Shared evenly', tone: 'present', icon: 'checkmark-circle' }
    : { text: 'Faster servers took more', tone: 'partial' };
};

function Result({ test }) {
  const theme = useTheme();
  const { result, students, running } = test;
  const { done, servers, successful } = result;
  const problems = Object.entries(result.problems);
  return (
    <>
      <Section title="Each server" action={running ? null : <Pill {...sharing(servers, done)} />}>
        <View style={{ padding: 18, gap: 18, borderRadius: theme.radius.large, ...theme.card }}>
          {servers.map((s) => (
            <View key={s.name} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Txt kind="strong">{/^\d+$/.test(s.name) ? `Server ${s.name}` : s.name}</Txt>
                <Txt kind="strong">{Math.round((s.requests / done) * 100)}%</Txt>
              </View>
              <Bar part={s.requests / done} />
              <Txt kind="small" color="muted">{plural(s.requests, 'student')}, {seconds(s.averageMs)} on average</Txt>
            </View>
          ))}
        </View>
      </Section>

      {!running && (
        <Section title="Result">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 18, paddingVertical: 10, borderRadius: theme.radius.large, ...theme.card }}>
            <Figure value={`${successful} of ${students}`} label="successful" />
            <Figure value={result.perSecond.toFixed(1)} label="students per second" />
            <Figure value={successful ? seconds(result.averageMs) : '--'} label="average wait" />
            <Figure value={successful ? seconds(result.slowestMs) : '--'} label="longest wait" />
          </View>
          {problems.map(([problem, n]) => (
            <Txt key={problem} kind="small" color="absent" style={{ marginTop: 10 }}>{n} failed: {problem}</Txt>
          ))}
        </Section>
      )}
    </>
  );
}

export default function LoadTest() {
  const theme = useTheme();
  const [students, setStudents] = useState('60');
  const [atOnce, setAtOnce] = useState('15');
  const [polling, setPolling] = useState(false);
  const { data: test, error, reload } = useLoad(load, polling ? 700 : undefined);
  const [save, saving] = useSave();
  const running = Boolean(test?.running);
  useEffect(() => { setPolling(running); }, [running]);

  const body = { students: Number(students), atOnce: Number(atOnce) };
  const problem = body.students < 1 || body.students > MAX_STUDENTS ? `Students must be 1 to ${MAX_STUDENTS}.`
    : body.atOnce < 1 || body.atOnce > MAX_AT_ONCE ? `At the same time must be 1 to ${MAX_AT_ONCE}.`
    : body.atOnce > body.students ? 'At the same time cannot be more than the students.' : '';

  const start = useCallback(async () => {
    if (await save(() => api.post('/admin/load-test', { students: Number(students), atOnce: Number(atOnce) }))) reload(true);
  }, [save, students, atOnce, reload]);

  const done = test?.result?.done || 0;
  return (
    <Screen inTabs>
      <Txt kind="title">Load test</Txt>
      <Txt color="muted" style={{ marginBottom: 18 }}>
        Sends a test photo from many students at once, to show how the face servers share the work. No attendance is marked.
      </Txt>

      <View style={{ padding: 18, borderRadius: theme.radius.large, ...theme.card }}>
        <NumberPicker label="Students" value={students} onChange={setStudents} step={10} max={MAX_STUDENTS} disabled={running} />
        <NumberPicker label="At the same time" value={atOnce} onChange={setAtOnce} step={5} max={MAX_AT_ONCE} disabled={running} />
        {problem ? <Txt kind="small" color="absent" style={{ marginVertical: 6 }}>{problem}</Txt> : null}
        <Button
          title={running ? `Testing, ${done} of ${test.students}` : 'Start the test'}
          icon={running ? undefined : 'play'}
          onPress={start}
          loading={saving}
          disabled={running || Boolean(problem)}
          style={{ marginTop: 10 }}
        />
        {running && <View style={{ marginTop: 14 }}><Bar part={done / test.students} color={theme.present} /></View>}
      </View>

      {error ? <View style={{ marginTop: 18 }}><LoadError message={error} onRetry={() => reload()} /></View> : null}
      {test?.error ? <Txt color="absent" style={{ marginTop: 18 }}>{test.error}</Txt> : null}
      {test?.result ? <Result test={test} /> : null}
    </Screen>
  );
}
