// The student's ID card, hanging from a lanyard, in the colours of the theme.
// The front says who the student is; the back shows their attendance.
import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { DEPARTMENTS, yearLabel } from '../utils/classes';
import { barcode } from '../utils/barcode';
import { attendanceAdvice, initials, shortDay } from '../utils/format';
import { FONT, useTheme } from '../theme';
import { Mark } from './Brand';
import Lanyard, { Mandala } from './Lanyard';
import { Meter, Txt } from './ui';

const PAD = 18;

// The academic year starts in June: "2026-27".
const sessionLabel = (date = new Date()) => {
  const start = date.getMonth() >= 5 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
};

const Label = ({ children, color = 'onPrimarySoft', style }) => (
  <Txt numberOfLines={1} color={color} style={[{ fontFamily: FONT.semibold, fontSize: 11, lineHeight: 15, letterSpacing: 1.1 }, style]}>
    {children}
  </Txt>
);

const Fact = ({ label, value, color, style }) => (
  <View style={style}>
    <Label color={color}>{label}</Label>
    <Txt kind="strong" color={color || 'onPrimarySoft'} numberOfLines={1}>{value}</Txt>
  </View>
);

function Header({ title }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 12 }}>
      <Mark size={18} color={theme.onPrimarySoft} tick={theme.primary} />
      <Label style={{ flex: 1 }}>{title}</Label>
      <Label>{sessionLabel()}</Label>
    </View>
  );
}

function Front({ student, overall }) {
  const theme = useTheme();
  const code = useMemo(() => barcode(student._id || ''), [student._id]);
  const low = overall?.isDefaulter;
  return (
    <View style={{ flex: 1, backgroundColor: theme.primarySoft, padding: PAD, paddingTop: 34 }}>
      <Mandala size={190} color={theme.primary} style={{ left: -70, bottom: -40, opacity: 0.35 }} />
      <Header title="STUDENT ID" />
      <Txt
        color="onPrimarySoft" numberOfLines={2} adjustsFontSizeToFit
        style={{ fontFamily: FONT.bold, fontSize: 28, lineHeight: 31, textTransform: 'uppercase' }}
      >
        {student.name}
      </Txt>
      <Label style={{ marginTop: 4 }}>{yearLabel(student).toUpperCase()}</Label>

      <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: 12 }}>
        <View style={{ position: 'absolute', right: -PAD - 26, top: -6, width: 190, height: 190, alignItems: 'center', justifyContent: 'center' }}>
          <Mandala size={190} color={theme.primary} style={{ left: 0, top: 0, opacity: 0.8 }} />
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: theme.hero, alignItems: 'center', justifyContent: 'center' }}>
            <Txt color="onHero" style={{ fontFamily: FONT.bold, fontSize: 32, lineHeight: 38 }}>{initials(student.name)}</Txt>
          </View>
        </View>
        {overall?.totalClasses > 0 && (
          <View
            style={{
              alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7,
              backgroundColor: '#0F1115', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 5,
            }}
          >
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: low ? '#FBBF24' : '#4ADE80' }} />
            <Label color="#FFFFFF" style={{ letterSpacing: 0.3 }}>{low ? 'Below 75%' : 'On track'}</Label>
          </View>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: 14, marginBottom: 8 }}>
        <Fact label="ROLL NO." value={student.rollNo} />
        <Fact label="COURSE" value={DEPARTMENTS[student.department]?.name || student.department} style={{ flex: 1 }} />
        <Fact label="DIVISION" value={student.division} />
      </View>
      {/* The student's id in the database. Dark on white, with an empty edge, so scanners can read it. */}
      <View style={{ height: 40, borderRadius: 6, backgroundColor: '#FFFFFF', paddingVertical: 5 }}>
        <Svg width="100%" height="100%" viewBox={`-10 0 ${code.width + 20} 28`} preserveAspectRatio="none">
          {code.bars.map((bar) => <Rect key={bar.x} x={bar.x} width={bar.width} height={28} fill="#000000" />)}
        </Svg>
      </View>
    </View>
  );
}

function Back({ report }) {
  const theme = useTheme();
  const overall = report?.overall;
  const some = overall?.totalClasses > 0;
  return (
    <View style={{ flex: 1, backgroundColor: theme.primarySoft }}>
      <Mandala size={170} color={theme.primary} style={{ right: -50, top: 30, opacity: 0.35 }} />
      <View style={{ flex: 1, padding: PAD, paddingTop: 34, paddingBottom: 10 }}>
        <Header title="ATTENDANCE" />
        <Txt kind="display" color="onPrimarySoft" style={{ fontSize: 50, lineHeight: 56 }}>{some ? `${overall.percentage}%` : '--'}</Txt>
        <Txt kind="small" color="onPrimarySoft" style={{ marginBottom: 6 }}>
          {some ? `${overall.attendedClasses} of ${overall.totalClasses} lectures attended` : 'No lectures yet'}
        </Txt>
        {overall && <Meter percentage={overall.percentage} color={theme.primary} track={theme.surface} mark={theme.onPrimarySoft} height={9} />}
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {some && <Txt kind="strong" color="onPrimarySoft" numberOfLines={3}>{attendanceAdvice(overall)}</Txt>}
        </View>
      </View>

      <View style={{ backgroundColor: theme.hero, borderTopLeftRadius: 40, padding: PAD, paddingVertical: 15, gap: 8, overflow: 'hidden' }}>
        <Mandala size={230} color={theme.heroFill} style={{ left: -30, top: -50, opacity: 0.22 }} />
        {report && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[['lectures missed', report.absentCount], ['days missed', report.days.fullyAbsent.length], ['present in a row', report.streaks.current]].map(([label, value]) => (
              <View key={label} style={{ flex: 1 }}>
                <Txt kind="heading" color="onHero">{value}</Txt>
                <Txt kind="small" color="onHeroMuted" style={{ fontSize: 12, lineHeight: 15 }}>{label}</Txt>
              </View>
            ))}
          </View>
        )}
        <Fact label="LAST ABSENT" color="onHero" value={report?.lastAbsent ? shortDay(report.lastAbsent.date) : report ? 'Never' : '--'} />
        <Txt kind="small" color="onHeroMuted" style={{ fontSize: 12, lineHeight: 16 }}>If found, return to the college office.</Txt>
      </View>
    </View>
  );
}

export default function IdCard({ student, report }) {
  return (
    <Lanyard
      front={<Front student={student} overall={report?.overall} />}
      back={<Back report={report} />}
      text="Attendify"
      label={sessionLabel()}
      accessibilityLabel={`Student ID card of ${student.name}, roll number ${student.rollNo}. Tap to turn it over.`}
    />
  );
}
