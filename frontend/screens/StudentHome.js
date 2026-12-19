import React, { useEffect, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../config/api';
import { getSession } from '../utils/session';
import { attendanceAdvice, clock, countdown, shortDay } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useStudentRegistration from '../hooks/useStudentRegistration';
import LanyardCard from '../components/LanyardCard';
import { Button, Empty, Enter, LinkButton, LoadError, Loading, Meter, Press, Screen, Section, Txt } from '../components/ui';

const CHECK_EVERY = 20000;

const loadOpen = async () => {
  const { data } = await api.get('/sessions/active');
  return data.map((s) => ({ ...s, endsAt: Date.now() + s.remainingMs }));
};
const loadReport = async () => (await api.get('/students/me/report')).data;

function OpenLecture({ lecture, now, onPress }) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.primarySoft, borderRadius: RADIUS.large, padding: 18, gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Txt kind="title" color="onPrimarySoft">{lecture.subject}</Txt>
          <Txt color="onPrimarySoft">{lecture.teacherName}</Txt>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Txt kind="title" color="onPrimarySoft" style={{ fontVariant: ['tabular-nums'] }}>
            {countdown(lecture.endsAt - now)}
          </Txt>
          <Txt kind="small" color="onPrimarySoft">left</Txt>
        </View>
      </View>
      <Button title="Mark attendance" icon="scan" onPress={onPress} />
    </View>
  );
}

function Overall({ stats }) {
  const theme = useTheme();
  const { overall } = stats;
  return (
    <View style={{ backgroundColor: theme.hero, borderRadius: RADIUS.large, padding: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Txt kind="display" color="onHero">{overall.totalClasses ? `${overall.percentage}%` : 'No data'}</Txt>
        <Txt kind="small" color="onHeroMuted" style={{ marginBottom: 8 }}>
          {overall.attendedClasses} of {overall.totalClasses} lectures
        </Txt>
      </View>
      <View style={{ marginTop: 10, marginBottom: 12 }}>
        <Meter percentage={overall.percentage} color={theme.heroFill} track={theme.heroTrack} mark={theme.onHero} height={10} />
      </View>
      <Txt color="onHero">{attendanceAdvice(overall)}</Txt>
    </View>
  );
}

export default function StudentHome() {
  const theme = useTheme();
  const navigation = useNavigation();
  const student = getSession()?.user || {};
  const open = useLoad(loadOpen, CHECK_EVERY);
  const stats = useLoad(loadReport, CHECK_EVERY * 3);
  const insets = useSafeAreaInsets();
  const faceStatus = useStudentRegistration();
  const [now, setNow] = useState(Date.now());
  const [pulled, setPulled] = useState(false);

  const lectures = (open.data || []).filter((l) => l.endsAt > now);
  const ticking = lectures.length > 0;
  const cardOnTop = !ticking && faceStatus !== 'missing'; // the lanyard then hangs from the top of the screen
  useEffect(() => {
    setNow(Date.now());
    if (!ticking) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking, open.data]);

  const refresh = async () => {
    setPulled(true);
    await Promise.all([open.reload(true), stats.reload(true)]);
    setPulled(false);
  };

  return (
    <Screen
      inTabs
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={theme.primary} colors={[theme.primary]} />}
    >
      {lectures.length > 0 && (
        <>
          <Txt kind="title">Hi, {student.name?.split(' ')[0]}</Txt>
          <Txt color="muted" style={{ marginBottom: 16 }}>A lecture is open. Mark your attendance before the time runs out.</Txt>
        </>
      )}

      {faceStatus === 'missing' && (
        <Enter style={{ marginBottom: 14 }}>
          <Press
            onPress={() => navigation.navigate('Face')}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16,
              borderRadius: RADIUS.medium, backgroundColor: theme.partialSoft,
            }}
          >
            <Ionicons name="happy-outline" size={26} color={theme.partial} />
            <View style={{ flex: 1 }}>
              <Txt kind="strong">Register your face</Txt>
              <Txt kind="small">You need this to mark attendance with your face.</Txt>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.text} />
          </Press>
        </Enter>
      )}

      {lectures.length > 0 && (
        <View style={{ gap: 12 }}>
          {lectures.map((lecture, i) => (
            <Enter key={lecture.sessionId} order={i}>
              <OpenLecture
                lecture={lecture}
                now={now}
                onPress={() => navigation.navigate('MarkAttendance', {
                  sessionId: lecture.sessionId, subject: lecture.subject, teacherName: lecture.teacherName,
                })}
              />
            </Enter>
          ))}
        </View>
      )}

      <View style={{ marginTop: cardOnTop ? 0 : 24 }}>
        <LanyardCard student={student} report={stats.data} fromTop={cardOnTop ? insets.top + 12 : 24} />
        <Txt kind="small" color="muted" center style={{ marginBottom: 18 }}>Tap the card to turn it over. Drag it to swing.</Txt>
      </View>

      {open.loading && !open.data ? (
        <Loading rows={1} height={90} />
      ) : open.error ? (
        <LoadError message={open.error} onRetry={() => open.reload()} />
      ) : !lectures.length && (
        <Empty
          icon="time-outline"
          title="No lecture is open"
          text="It appears here as soon as your teacher starts attendance."
        />
      )}

      <Section title="Your attendance">
        {stats.loading && !stats.data ? (
          <Loading rows={1} height={170} />
        ) : stats.error ? (
          <LoadError message={stats.error} onRetry={() => stats.reload()} />
        ) : stats.data && (
          <>
            <Enter order={1}><Overall stats={stats.data} /></Enter>
            <View style={{ marginTop: 10 }}>
              {stats.data.subjects.map((s, i) => (
                <Enter key={s.subject} order={i + 2} style={{ paddingVertical: 14 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
                    <Txt kind="strong" style={{ flex: 1 }}>{s.subject}</Txt>
                    <Txt kind="strong" color={s.isDefaulter ? 'absent' : 'text'}>{s.percentage}%</Txt>
                  </View>
                  <Meter percentage={s.percentage} color={s.isDefaulter ? theme.absent : theme.primary} height={6} />
                  <Txt kind="small" color="muted" style={{ marginTop: 4 }}>
                    {s.attendedClasses} of {s.totalClasses} lectures{s.isDefaulter ? ', below 75%' : ''}
                  </Txt>
                </Enter>
              ))}
            </View>
          </>
        )}
      </Section>

      {stats.data && (
        <Section
          title="Recent absences"
          action={<LinkButton title="Full report" onPress={() => navigation.navigate('Report')} />}
        >
          {!stats.data.absences.length ? (
            <Txt color="muted">You have not missed a lecture this year.</Txt>
          ) : stats.data.absences.slice(0, 4).map((a, i) => (
            <Enter
              key={a.sessionId}
              order={i}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
                borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
              }}
            >
              <Ionicons name="close-circle" size={22} color={theme.absent} />
              <View style={{ flex: 1 }}>
                <Txt kind="strong">{a.subject}</Txt>
                <Txt kind="small" color="muted">{shortDay(a.date)}, {clock(a.openedAt)}{a.teacherName ? `, ${a.teacherName}` : ''}</Txt>
              </View>
            </Enter>
          ))}
          {stats.data.absentCount > 4 && (
            <Button
              title={`See all ${stats.data.absentCount} absences`}
              kind="soft"
              icon="list"
              onPress={() => navigation.navigate('Report')}
              style={{ marginTop: 10 }}
            />
          )}
        </Section>
      )}
    </Screen>
  );
}
