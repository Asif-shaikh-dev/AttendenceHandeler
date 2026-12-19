import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Toast from 'react-native-toast-message';
import QRCode from 'react-native-qrcode-svg';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api, { errorMessage } from '../config/api';
import { getLocation } from '../utils/location';
import { classParams, yearLabel } from '../utils/classes';
import { clock, countdown, plural } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import ClassStamp from '../components/ClassStamp';
import { Button, Empty, Enter, IconButton, LinkButton, LoadError, Loading, Pill, Press, Screen, Section, Sheet, Tabs, TopBar, Txt } from '../components/ui';

const QR_REFRESH_MS = 5000; // the server changes the code every 15 seconds
const WATCH_MS = 5000;

// The moving QR code and the time left. Students scan it from their seats.
function LiveCode({ session, endsAt, onEnd }) {
  const theme = useTheme();
  const { sessionId } = session;
  const [code, setCode] = useState(null);
  const [now, setNow] = useState(Date.now());
  const left = endsAt - now;
  const over = left <= 0;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => { if (over) onEnd(); }, [over, onEnd]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const { data } = await api.get(`/teachers/sessions/${sessionId}/qr`);
        if (active) setCode(JSON.stringify({ sessionId: data.sessionId, code: data.code }));
      } catch (error) {
        if (active && error.response?.status === 410) onEnd(); // closed from another phone
      }
    };
    refresh();
    const timer = setInterval(refresh, QR_REFRESH_MS);
    return () => { active = false; clearInterval(timer); };
  }, [sessionId, onEnd]);

  return (
    <Enter style={{ alignItems: 'center', backgroundColor: theme.surface, borderRadius: RADIUS.large, borderWidth: 1, borderColor: theme.border, padding: 20, gap: 12 }}>
      <View style={{ width: 248, height: 248, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: RADIUS.small }}>
        {code ? <QRCode value={code} size={224} /> : <ActivityIndicator color={theme.primary} />}
      </View>
      <Txt kind="display" accessibilityLabel={`${countdown(left)} left`} style={{ fontVariant: ['tabular-nums'] }}>{countdown(left)}</Txt>
      <Txt color="muted" center>Students can scan this code or use their face.</Txt>
    </Enter>
  );
}

function EmailStatus({ emails, onResend }) {
  const { configured, sending, sent, pending, noAccount } = emails;
  const lines = [
    sending && `Sending emails: ${sent} of ${sent + pending} sent.`,
    !sending && sent > 0 && `${plural(sent, 'absent student')} got an email.`,
    !sending && pending > 0 && (configured
      ? `${plural(pending, 'email')} could not be sent.`
      : `${plural(pending, 'email')} waiting. Email is not set up on the server yet.`),
    noAccount > 0 && `${plural(noAccount, 'absent student')} without an app account could not be emailed.`,
  ].filter(Boolean);
  return (
    <View style={{ gap: 6 }}>
      {lines.map((line) => <Txt key={line} color="muted">{line}</Txt>)}
      {configured && !sending && pending > 0 && <LinkButton title="Send the emails again" onPress={onResend} />}
    </View>
  );
}

function StudentRow({ student, first, onToggle }) {
  const theme = useTheme();
  const present = student.status === 'P';
  const Row = onToggle ? Press : View;
  return (
    <Row
      {...(onToggle && {
        onPress: () => onToggle(student),
        accessibilityRole: 'switch',
        accessibilityState: { checked: present },
        accessibilityLabel: `Roll ${student.rollNo}, ${student.name}, ${present ? 'present' : 'absent'}`,
      })}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8,
        borderTopWidth: first ? 0 : 1, borderTopColor: theme.border,
      }}
    >
      <Txt kind="strong" color="muted" style={{ width: 40, fontVariant: ['tabular-nums'] }}>{student.rollNo}</Txt>
      <View style={{ flex: 1 }}>
        <Txt kind="strong">{student.name}</Txt>
        {!student.hasAccount && <Txt kind="small" color="muted">No app account</Txt>}
      </View>
      <Pill text={present ? 'Present' : 'Absent'} icon={present ? 'checkmark' : 'close'} tone={present ? 'present' : 'absent'} />
    </Row>
  );
}

export default function ClassAttendance() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { params } = useRoute();
  const lectureClass = params.lectureClass;

  const [sessionId, setSessionId] = useState(params.session?.sessionId || null); // null: today's unfinished lecture
  const [every, setEvery] = useState(0);
  const [working, setWorking] = useState('');
  const [asking, setAsking] = useState(''); // '' | 'finalize' | 'new'
  const [filter, setFilter] = useState('all');
  const [edits, setEdits] = useState({}); // marks still being saved: rollNo -> { present, id }
  const saving = useRef(Promise.resolve());
  const editId = useRef(0);

  const load = useCallback(async () => {
    let id = sessionId;
    let overview = null;
    if (!id) {
      overview = (await api.get('/teachers/classes/overview', { params: classParams(lectureClass) })).data;
      id = overview.session?.sessionId;
    }
    if (!id) return { overview, session: null, students: [] };
    const { data } = await api.get(`/teachers/sessions/${id}/roster`);
    return { ...data, endsAt: Date.now() + data.session.remainingMs };
  }, [sessionId, lectureClass]);

  const { data, error, reload } = useLoad(load, every);
  const session = data?.session;
  const state = session?.state;

  // Watch for new marks while the lecture is open, and for progress while emails are sent.
  useEffect(() => {
    setEvery(state === 'open' || session?.emails?.sending ? WATCH_MS : 0);
  }, [state, session?.emails?.sending]);

  const onEnd = useCallback(() => reload(true), [reload]);

  const students = (data?.students || []).map((s) => (
    edits[s.rollNo] ? { ...s, status: edits[s.rollNo].present ? 'P' : 'A' } : s));
  const present = students.filter((s) => s.status === 'P');
  const absent = students.filter((s) => s.status === 'A');
  const shown = { all: students, present, absent }[filter];
  const emailed = absent.filter((s) => s.hasAccount).length;

  const run = async (label, work) => {
    setAsking('');
    setWorking(label);
    try {
      await work();
    } catch (err) {
      Toast.show({ type: 'error', text1: errorMessage(err) });
      reload(true);
    } finally {
      setWorking('');
    }
  };
  // Shows the lecture the server answered with.
  const show = async (id) => {
    if (id === sessionId) await reload(true);
    else setSessionId(id);
  };

  const start = (mode, newLecture = false) =>
    run(mode === 'live' ? 'Finding your location...' : 'Starting...', async () => {
      const location = mode === 'live' ? await getLocation() : undefined;
      const { data: reply } = await api.post('/teachers/sessions/start', { ...classParams(lectureClass), mode, newLecture, location });
      setFilter('all');
      await show(reply.session.sessionId);
    });

  const stop = () => run('Closing...', async () => {
    await api.post(`/teachers/sessions/${session.sessionId}/stop`);
    await show(session.sessionId);
  });

  const finalize = () => run('Finalizing...', async () => {
    await saving.current; // marks still on their way
    await api.post(`/teachers/sessions/${session.sessionId}/finalize`);
    Toast.show({ type: 'success', text1: 'Attendance is final' });
    await show(session.sessionId);
  });

  const resend = () => run('Sending...', async () => {
    await api.post(`/teachers/sessions/${session.sessionId}/resend-emails`);
    await show(session.sessionId);
  });

  // Shows the mark at once and saves it in the background, in the order it was tapped.
  const mark = (marks) => {
    const id = ++editId.current;
    const target = session.sessionId;
    setEdits((all) => ({ ...all, ...Object.fromEntries(marks.map((m) => [m.rollNo, { present: m.present, id }])) }));
    saving.current = saving.current.then(async () => {
      try {
        await api.post(`/teachers/sessions/${target}/manual`, { marks });
      } catch (err) {
        Toast.show({ type: 'error', text1: 'Not saved', text2: errorMessage(err) });
      }
      await reload(true);
      setEdits((all) => Object.fromEntries(Object.entries(all).filter(([, e]) => e.id !== id)));
    });
  };

  const startButtons = (newLecture) => (
    <>
      <Button title="Start live attendance" icon="radio-outline" onPress={() => start('live', newLecture)} />
      <Button title="Mark by hand" icon="create-outline" kind="soft" onPress={() => start('manual', newLecture)} />
    </>
  );

  const editable = session?.editable;
  const footer = working ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 52 }}>
      <ActivityIndicator color={theme.primary} />
      <Txt kind="strong">{working}</Txt>
    </View>
  ) : state === 'open' ? (
    <Button title="Close attendance" icon="stop-circle-outline" kind="danger" onPress={stop} />
  ) : state === 'closed' ? (
    <Button title="Finalize attendance" icon="lock-closed-outline" onPress={() => setAsking('finalize')} />
  ) : null;

  return (
    <Screen footer={footer}>
      <TopBar
        onBack={() => navigation.goBack()}
        right={<IconButton icon="stats-chart-outline" label="History of this class" onPress={() => navigation.navigate('ClassHistory', { lectureClass })} />}
      />
      <ClassStamp lectureClass={lectureClass} />

      <View style={{ marginTop: 20, gap: 14 }}>
        {error && !data ? (
          <LoadError message={error} onRetry={() => reload()} />
        ) : !data ? (
          <Loading rows={3} />
        ) : !session ? (
          <Enter style={{ gap: 12 }}>
            <Txt>
              {data.overview.studentCount
                ? `${plural(data.overview.studentCount, 'student')} on the class list, ${data.overview.accountCount} with an app account.`
                : 'There are no students on this class list yet. The class teacher adds them.'}
            </Txt>
            {!working && startButtons(false)}
            <Txt kind="small" color="muted">
              Live: students mark themselves for 10 minutes, with their face or your QR code.
              By hand: you mark everyone yourself. No phones or location needed.
            </Txt>
          </Enter>
        ) : (
          <>
            {state === 'open' && <LiveCode session={session} endsAt={data.endsAt} onEnd={onEnd} />}
            {state !== 'open' && (
              <Enter style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Pill
                    text={state === 'final' ? 'Final' : 'Not finalized'}
                    icon={state === 'final' ? 'lock-closed' : 'time-outline'}
                    tone={state === 'final' ? 'present' : 'partial'}
                  />
                  <Txt kind="small" color="muted">{session.date}, {clock(session.openedAt)}</Txt>
                </View>
                {session.emails && <EmailStatus emails={session.emails} onResend={resend} />}
                {!working && (state === 'final' ? (
                  <Button title="Start another lecture" kind="soft" icon="add" onPress={() => setAsking('new')} />
                ) : (
                  <View style={{ gap: 4 }}>
                    <Button title="Open for 10 more minutes" kind="soft" icon="radio-outline" onPress={() => start('live')} />
                    <View style={{ alignItems: 'center' }}>
                      <LinkButton title="This is a different lecture" onPress={() => setAsking('new')} />
                    </View>
                  </View>
                ))}
              </Enter>
            )}
          </>
        )}
      </View>

      {session && (
        <Section
          title={`${present.length} of ${students.length} present`}
          action={editable && absent.length > 0 && (
            <LinkButton title="Mark all present" onPress={() => mark(absent.map((s) => ({ rollNo: s.rollNo, present: true })))} />
          )}
        >
          <Tabs
            options={[
              { value: 'all', label: `All ${students.length}` },
              { value: 'present', label: `Present ${present.length}` },
              { value: 'absent', label: `Absent ${absent.length}` },
            ]}
            value={filter}
            onChange={setFilter}
          />
          <Txt kind="small" color="muted" style={{ marginTop: 10 }}>
            {!editable
              ? 'This attendance is fixed and can no longer be changed.'
              : `Tap a student to change the mark. You can do this until ${clock(session.editableUntil)}.${state === 'final' ? ' It does not send new emails.' : ''}`}
          </Txt>
          <View style={{ marginTop: 8 }}>
            {shown.map((s, i) => (
              <StudentRow
                key={s.rollNo}
                student={s}
                first={i === 0}
                onToggle={editable ? (x) => mark([{ rollNo: x.rollNo, present: x.status !== 'P' }]) : undefined}
              />
            ))}
            {!shown.length && (
              <View style={{ marginTop: 12 }}>
                <Empty icon="people-outline" title={students.length ? 'Nobody here' : 'No students on this class list'} />
              </View>
            )}
          </View>
        </Section>
      )}

      <Sheet
        open={asking === 'finalize'}
        title={`Finalize Division ${lectureClass.division}?`}
        text={`${lectureClass.subject}, ${yearLabel(lectureClass)}. Students can no longer mark themselves. You can still correct marks until ${session ? clock(session.editableUntil) : ''}.`}
        onClose={() => setAsking('')}
      >
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {[['Present', present.length, 'present'], ['Absent', absent.length, 'absent']].map(([label, count, tone]) => (
            <View key={label} style={{ flex: 1, padding: 14, borderRadius: RADIUS.medium, backgroundColor: theme[`${tone}Soft`] }}>
              <Txt kind="display" color={tone}>{count}</Txt>
              <Txt kind="small" color={tone}>{label}</Txt>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginVertical: 8 }}>
          <Ionicons name="mail-outline" size={20} color={theme.muted} />
          <Txt color="muted" style={{ flex: 1 }}>
            {emailed ? `${plural(emailed, 'absent student')} will get an email.` : 'No emails will be sent.'}
          </Txt>
        </View>
        <Button title="Finalize" icon="lock-closed-outline" onPress={finalize} />
        <Button title="Not yet" kind="plain" onPress={() => setAsking('')} />
      </Sheet>

      <Sheet
        open={asking === 'new'}
        title="Start a new lecture?"
        text={`${lectureClass.subject}, ${yearLabel(lectureClass)}, Division ${lectureClass.division}. It counts as one more lecture for every student.${state === 'closed' ? ' The earlier one stays under Today until you finalize it.' : ''}`}
        onClose={() => setAsking('')}
      >
        {startButtons(true)}
        <Button title="Cancel" kind="plain" onPress={() => setAsking('')} />
      </Sheet>
    </Screen>
  );
}
