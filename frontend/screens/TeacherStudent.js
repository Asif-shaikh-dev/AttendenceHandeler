// One student, as a teacher sees them: details, attendance in every subject and each absence.
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import api from '../config/api';
import { yearLabel } from '../utils/classes';
import { initials, plural } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import { AbsenceList, MonthBars, ReportTiles, SubjectList, WeekdayPattern } from '../components/AttendanceReport';
import { Enter, LoadError, Loading, Meter, Pill, Screen, Section, Tabs, TopBar, Txt } from '../components/ui';

const REASON = { teaches: 'You teach this class', classTeacher: 'You are the class teacher', role: 'Through your department role' };

export default function TeacherStudent() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { student: picked } = useRoute().params;
  const load = useCallback(async () => (await api.get('/teachers/student', {
    params: { department: picked.department, year: picked.year, division: picked.division, rollNo: picked.rollNo },
  })).data, [picked]);
  const { data, error, reload } = useLoad(load);
  const [subject, setSubject] = useState('all');
  const [view, setView] = useState('summary');

  const student = data?.student || picked;
  const report = data?.report;
  const mine = data?.mySubjects || [];
  const myRows = report?.subjects.filter((s) => mine.some((m) => m.toLowerCase() === s.subject.toLowerCase())) || [];

  return (
    <Screen>
      <TopBar onBack={() => navigation.goBack()} />

      <Enter style={{ backgroundColor: theme.hero, borderRadius: RADIUS.large, padding: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: theme.heroFill, alignItems: 'center', justifyContent: 'center' }}>
            <Txt kind="heading" color="hero">{initials(student.name)}</Txt>
          </View>
          <View style={{ flex: 1 }}>
            <Txt kind="title" color="onHero" numberOfLines={2} style={{ fontSize: 23, lineHeight: 28 }}>{student.name}</Txt>
            <Txt kind="small" color="onHeroMuted">
              Roll {student.rollNo}, {yearLabel(student)}, Division {student.division}
            </Txt>
          </View>
        </View>
        {report && (
          <View style={{ marginTop: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <Txt kind="display" color="onHero" style={{ fontSize: 36, lineHeight: 42 }}>
                {report.overall.totalClasses ? `${report.overall.percentage}%` : '--'}
              </Txt>
              <Txt kind="small" color="onHeroMuted" style={{ marginBottom: 6 }}>
                all subjects, {report.overall.attendedClasses} of {report.overall.totalClasses}
              </Txt>
            </View>
            <Meter percentage={report.overall.percentage} color={theme.heroFill} track={theme.heroTrack} mark={theme.onHero} height={8} />
          </View>
        )}
      </Enter>

      {data && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
          <Pill text={REASON[data.reason]} tone="primary" />
          <Pill
            text={student.hasAccount ? 'Has the app' : 'No app account'}
            icon={student.hasAccount ? 'phone-portrait-outline' : 'alert-circle-outline'}
            tone={student.hasAccount ? 'present' : 'partial'}
          />
          {report?.overall.isDefaulter && <Pill text="Below 75%" icon="warning-outline" tone="absent" />}
        </View>
      )}
      {student.email ? <Txt kind="small" color="muted" style={{ marginTop: 8 }} selectable>{student.email}</Txt> : null}

      {error && !data ? (
        <View style={{ marginTop: 20 }}><LoadError message={error} onRetry={() => reload()} /></View>
      ) : !report ? (
        <View style={{ marginTop: 20 }}><Loading rows={4} height={90} /></View>
      ) : (
        <>
          {myRows.length > 0 && (
            <Section title={myRows.length === 1 ? 'In your subject' : 'In your subjects'}>
              {myRows.map((s) => (
                <View key={s.subject} style={{ marginBottom: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Txt kind="strong">{s.subject}</Txt>
                    <Txt kind="strong" color={s.isDefaulter ? 'absent' : 'text'}>{s.percentage}%</Txt>
                  </View>
                  <Meter percentage={s.percentage} color={s.isDefaulter ? theme.absent : theme.primary} height={6} />
                  <Txt kind="small" color="muted">{plural(s.absent, 'lecture')} missed of {s.totalClasses}</Txt>
                </View>
              ))}
            </Section>
          )}

          <View style={{ marginTop: 24 }}>
            <Tabs
              options={[{ value: 'summary', label: 'Summary' }, { value: 'absences', label: `Absences (${report.absentCount})` }]}
              value={view}
              onChange={setView}
            />
          </View>

          {view === 'summary' ? (
            <>
              <View style={{ marginTop: 16 }}><ReportTiles report={report} /></View>
              <Section title="All subjects, lowest first">
                <SubjectList
                  subjects={report.subjects}
                  mine={mine}
                  picked={subject}
                  onPick={(s) => { setSubject(s); setView('absences'); }}
                />
              </Section>
              <Section title="Month by month"><MonthBars months={report.months} /></Section>
              <Section title="Days of the week"><WeekdayPattern weekdays={report.weekdays} /></Section>
            </>
          ) : (
            <View style={{ marginTop: 16 }}>
              <AbsenceList report={report} subject={subject} onSubject={setSubject} />
            </View>
          )}
        </>
      )}
    </Screen>
  );
}
