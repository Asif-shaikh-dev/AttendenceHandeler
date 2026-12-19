// The student's full attendance report: when they were absent, in what, and how it is going.
import React, { useState } from 'react';
import { RefreshControl, View } from 'react-native';
import api from '../config/api';
import { attendanceAdvice } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import { AbsenceList, MonthBars, ReportTiles, SubjectList, WeekdayPattern } from '../components/AttendanceReport';
import { Enter, LoadError, Loading, Meter, Screen, Section, Txt } from '../components/ui';

const load = async () => (await api.get('/students/me/report')).data;

export default function StudentReport() {
  const theme = useTheme();
  const { data: report, error, reload } = useLoad(load);
  const [subject, setSubject] = useState('all');
  const [pulled, setPulled] = useState(false);

  const refresh = async () => {
    setPulled(true);
    await reload(true);
    setPulled(false);
  };

  return (
    <Screen
      inTabs
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={theme.primary} colors={[theme.primary]} />}
    >
      <Txt kind="title">Attendance report</Txt>
      <Txt color="muted" style={{ marginBottom: 20 }}>{report ? `Academic year ${report.academicYear}` : ' '}</Txt>

      {error && !report ? (
        <LoadError message={error} onRetry={() => reload()} />
      ) : !report ? (
        <Loading rows={4} height={100} />
      ) : (
        <>
          <Enter style={{ backgroundColor: theme.hero, borderRadius: RADIUS.large, padding: 20, marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <Txt kind="display" color="onHero">{report.overall.totalClasses ? `${report.overall.percentage}%` : 'No data'}</Txt>
              <Txt kind="small" color="onHeroMuted" style={{ marginBottom: 8 }}>
                {report.overall.attendedClasses} of {report.overall.totalClasses} lectures
              </Txt>
            </View>
            <View style={{ marginVertical: 10 }}>
              <Meter percentage={report.overall.percentage} color={theme.heroFill} track={theme.heroTrack} mark={theme.onHero} height={10} />
            </View>
            <Txt color="onHero">{attendanceAdvice(report.overall)}</Txt>
          </Enter>

          <ReportTiles report={report} />

          <Section title="Month by month">
            <MonthBars months={report.months} />
          </Section>

          <Section title="By subject, lowest first">
            <Txt kind="small" color="muted" style={{ marginTop: -8, marginBottom: 4 }}>Tap a subject to see only its absences below.</Txt>
            <SubjectList subjects={report.subjects} picked={subject} onPick={setSubject} />
          </Section>

          <Section title="Days of the week">
            <WeekdayPattern weekdays={report.weekdays} />
          </Section>

          <Section title={subject === 'all' ? 'Every absence' : `Absences in ${subject}`}>
            <AbsenceList report={report} subject={subject} onSubject={setSubject} />
          </Section>
        </>
      )}
    </Screen>
  );
}
