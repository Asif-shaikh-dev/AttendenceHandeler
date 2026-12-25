import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import Toast from 'react-native-toast-message';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { classParams } from '../utils/classes';
import { clock, dayKey, plural, shortDay } from '../utils/format';
import { shareSheet } from '../utils/exportSheet';
import { useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import ClassStamp from '../components/ClassStamp';
import LectureChart from '../components/LectureChart';
import { Button, Card, Choices, Empty, IconButton, LinkButton, LoadError, Loading, Meter, Pill, Press, Screen, Sheet, Tabs, TopBar, Txt } from '../components/ui';

const PERIODS = [{ value: 30, label: '30 days' }, { value: 90, label: '3 months' }, { value: 365, label: '1 year' }];

export default function ClassHistory() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { lectureClass } = useRoute().params;
  const [days, setDays] = useState(30);
  const [view, setView] = useState('lectures');
  const [onlyLow, setOnlyLow] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    const from = new Date();
    from.setDate(from.getDate() - days);
    return (await api.get('/teachers/history', {
      params: { ...classParams(lectureClass), from: dayKey(from), to: dayKey() },
    })).data;
  }, [days, lectureClass]);
  const { data, error, loading, reload } = useLoad(load);

  const share = async (title, students) => {
    setExporting(false);
    try {
      await shareSheet({ title, lectureClass, students, history: data.history, from: data.from, to: data.to });
    } catch {
      Toast.show({ type: 'error', text1: 'Could not export the file' });
    }
  };

  const chart = (data?.history || [])
    .map(({ sessionId, date, openedAt, presentCount, total }) => ({ sessionId, date, openedAt, present: presentCount, total }))
    .reverse(); // oldest first
  const students = data ? (onlyLow ? data.defaulters : data.students) : [];

  return (
    <Screen>
      <TopBar
        onBack={() => navigation.goBack()}
        right={<IconButton icon="share-outline" label="Export" disabled={!data?.history.length} onPress={() => setExporting(true)} />}
      />
      <ClassStamp lectureClass={lectureClass} />

      <View style={{ marginTop: 20 }}>
        <Choices options={PERIODS} value={days} onChange={setDays} />
        <Tabs
          options={[{ value: 'lectures', label: 'Lectures' }, { value: 'students', label: 'Students' }]}
          value={view}
          onChange={setView}
        />
      </View>

      <View style={{ marginTop: 14 }}>
        {error && !data ? (
          <LoadError message={error} onRetry={() => reload()} />
        ) : !data ? (
          <Loading rows={5} height={56} />
        ) : view === 'lectures' ? (
          <View style={{ opacity: loading ? 0.6 : 1 }}>
            <View style={{ marginBottom: 14 }}><LectureChart lectures={chart} /></View>
            {data.history.length > 0 && <Card>{data.history.map((l, i) => (
              <Press
                key={l.sessionId}
                onPress={() => navigation.push('ClassAttendance', { lectureClass, session: { sessionId: l.sessionId } })}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14,
                  borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Txt kind="strong">{shortDay(l.date)}</Txt>
                  <Txt kind="small" color="muted">{clock(l.openedAt)}, {l.presentCount} of {l.total} present</Txt>
                </View>
                {!l.finalized && <Pill text="Not finalized" tone="partial" />}
                <Ionicons name="chevron-forward" size={18} color={theme.muted} />
              </Press>
            ))}</Card>}
          </View>
        ) : (
          <View style={{ opacity: loading ? 0.6 : 1 }}>
            <LinkButton
              title={onlyLow ? `Show all ${data.students.length}` : `Below 75% (${data.defaulters.length})`}
              onPress={() => setOnlyLow(!onlyLow)}
            />
            {!students.length && (
              <Empty icon="people-outline" title={onlyLow ? 'Nobody is below 75%' : 'No students on this class list'} />
            )}
            {students.length > 0 && <Card>{students.map((s, i) => (
              <View
                key={s.rollNo}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
                  borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
                }}
              >
                <Txt kind="strong" color="muted" style={{ width: 40 }}>{s.rollNo}</Txt>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                    <Txt kind="strong" style={{ flex: 1 }}>{s.name}</Txt>
                    <Txt kind="strong" color={s.isDefaulter ? 'absent' : 'text'}>{s.totalClasses ? `${s.percentage}%` : ''}</Txt>
                  </View>
                  <Meter percentage={s.percentage} height={5} color={s.isDefaulter ? theme.absent : theme.primary} />
                  <Txt kind="small" color="muted">{s.attendedClasses} of {plural(s.totalClasses, 'lecture')}</Txt>
                </View>
              </View>
            ))}</Card>}
          </View>
        )}
      </View>

      <Sheet open={exporting} title="Export" text="Print it or send it to someone." onClose={() => setExporting(false)}>
        <Button title="Full attendance sheet" icon="document-text-outline" onPress={() => share('Attendance sheet', data.students)} />
        <Button
          title={`Students below 75% (${data?.defaulters.length || 0})`}
          kind="soft"
          disabled={!data?.defaulters.length}
          onPress={() => share('Students below 75%', data.defaulters)}
        />
        <Button title="Cancel" kind="plain" onPress={() => setExporting(false)} />
      </Sheet>

    </Screen>
  );
}
