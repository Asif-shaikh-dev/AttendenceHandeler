import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import AnimatedBubbles from '../components/AnimatedBubbles';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView,
  ActivityIndicator, Alert, Platform, StatusBar, BackHandler
} from 'react-native';
import Toast from 'react-native-toast-message';
import QRCode from 'react-native-qrcode-svg';
import TextTicker from 'react-native-text-ticker';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api, { errorMessage } from '../config/api';
import { getSession } from '../utils/session';
import { getLocation } from '../utils/location';
import { logout } from '../navigation/navigationRef';

const QR_REFRESH_MS = 5000; // the server changes the code every 15 seconds

const confirmLogout = () => {
  Alert.alert('Log out?', 'Open attendance stays open until its time ends.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Log out', onPress: logout },
  ]);
  return true; // stops the default back button action
};

export default function TeacherQR() {
  const navigation = useNavigation();
  const teacher = getSession()?.user;
  const [division, setDivision] = useState('A');
  const divisionRef = useRef(division); // ignores replies for a division no longer on screen
  divisionRef.current = division;
  const [session, setSession] = useState(null); // today's latest lecture, or null
  const [endsAt, setEndsAt] = useState(null);
  const [remaining, setRemaining] = useState(0);
  const [qrValue, setQrValue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState('');
  const [loadError, setLoadError] = useState('');

  const isOpen = endsAt !== null;

  const showSession = useCallback((next) => {
    setSession(next);
    setQrValue(null);
    setRemaining(next?.remainingMs || 0);
    setEndsAt(next?.remainingMs > 0 ? Date.now() + next.remainingMs : null);
  }, []);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    showSession(null);
    try {
      const { data } = await api.get('/teachers/sessions/current', { params: { division } });
      if (divisionRef.current === division) showSession(data.session);
    } catch (error) {
      if (divisionRef.current === division) setLoadError(errorMessage(error));
    } finally {
      if (divisionRef.current === division) setLoading(false);
    }
  }, [division, showSession]);

  useFocusEffect(
    useCallback(() => {
      loadSession();
      const back = BackHandler.addEventListener('hardwareBackPress', confirmLogout);
      return () => back.remove();
    }, [loadSession])
  );

  // Countdown
  useEffect(() => {
    if (!endsAt) return undefined;
    const timer = setInterval(() => {
      const left = endsAt - Date.now();
      setRemaining(Math.max(0, left));
      if (left <= 0) {
        setEndsAt(null);
        setQrValue(null);
        Toast.show({ type: 'info', text1: 'Attendance closed', text2: 'The 10 minutes are over' });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  // Keep the QR code fresh while attendance is open
  useEffect(() => {
    if (!isOpen || !session?.sessionId) return undefined;
    let active = true;
    const refresh = async () => {
      try {
        const { data } = await api.get(`/teachers/sessions/${session.sessionId}/qr`);
        if (active) setQrValue(JSON.stringify({ sessionId: data.sessionId, code: data.code }));
      } catch (error) {
        if (active && error.response?.status === 410) {
          setEndsAt(null); // closed from another phone
          setQrValue(null);
        }
      }
    };
    refresh();
    const timer = setInterval(refresh, QR_REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isOpen, session?.sessionId]);

  const start = async (newLecture) => {
    try {
      setWorking('Getting your location...');
      const location = await getLocation();
      setWorking('Opening attendance...');
      const { data } = await api.post('/teachers/sessions/start', { division, newLecture, location });
      showSession(data.session);
      Toast.show({ type: 'success', text1: `Attendance open for Div ${division}` });
    } catch (error) {
      Toast.show({ type: 'error', text1: errorMessage(error) });
    } finally {
      setWorking('');
    }
  };

  const stop = async () => {
    try {
      setWorking('Closing attendance...');
      await api.post('/teachers/sessions/stop', { division });
      setEndsAt(null);
      setQrValue(null);
      Toast.show({ type: 'success', text1: 'Attendance closed' });
    } catch (error) {
      Toast.show({ type: 'error', text1: errorMessage(error) });
    } finally {
      setWorking('');
    }
  };

  const handlePresenty = () => {
    if (isOpen) return stop();
    if (!session) return start(false);
    return Alert.alert('Open attendance', `You already took attendance for Div ${division} today.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Same lecture', onPress: () => start(false) },
      { text: 'New lecture', onPress: () => start(true) },
    ]);
  };

  const formatTime = (ms) => {
    const seconds = Math.ceil(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  };

  return (
    <LinearGradient
      colors={['#50a3a2', '#53e3a6']}
      style={{ flex: 1 }}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      <AnimatedBubbles />
      <SafeAreaView style={styles.container}>

        <View style={styles.header}>
          <TextTicker
            style={styles.tickerText}
            duration={6000}
            loop
            bounce
            repeatSpacer={50}
            marqueeDelay={1000}
          >
            {[teacher?.name, teacher?.subject, teacher?.year].filter(Boolean).join(' - ').toUpperCase()}
          </TextTicker>

          <TouchableOpacity style={styles.logOutBtn} onPress={confirmLogout}>
            <Text style={styles.logout}>Logout</Text>
          </TouchableOpacity>
        </View>

        {/* Division Selector */}
        <View style={styles.divSelect}>
          {['A', 'B'].map(div => (
            <TouchableOpacity
              key={div}
              style={[
                styles.divBtn,
                division === div ? styles.active : styles.inactive
              ]}
              onPress={() => setDivision(div)}
              disabled={Boolean(working)}
            >
              <Text style={{
                color: division === div ? '#fff' : '#64748b',
                fontWeight: '500'
              }}>
                Div {div}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={{ marginTop: 40, alignItems: 'center' }}>
          {loading || working ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#fff" />
              <Text style={styles.loadingText}>{working || 'Loading...'}</Text>
            </View>
          ) : loadError ? (
            <View style={styles.loadingContainer}>
              <Text style={styles.errorText}>{loadError}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={loadSession}>
                <Text style={styles.retryBtnText}>Try Again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {isOpen && (qrValue ? (
                <QRCode value={qrValue} size={250} quietZone={10} />
              ) : (
                <ActivityIndicator size="large" color="#fff" style={{ height: 250 }} />
              ))}
              <Text style={styles.qrLabel}>
                {isOpen
                  ? `QR for ${session.subject} - Div ${division}`
                  : `Attendance is closed for Div ${division}`}
              </Text>

              <View style={styles.PresntyDiv}>
                <TouchableOpacity
                  style={[
                    styles.presentyBtn,
                    isOpen ? styles.presentyActive : styles.presentyInactive,
                  ]}
                  onPress={handlePresenty}
                >
                  <Text style={styles.presentyText}>
                    {isOpen ? 'Disable Presenty' : 'Set Presenty Active'}
                  </Text>
                </TouchableOpacity>

                {isOpen && (
                  <View style={styles.timerContainer}>
                    <Text style={styles.timerText}>
                      Time remaining: {formatTime(remaining)}
                    </Text>
                  </View>
                )}

                <TouchableOpacity
                  style={styles.monitorBtn}
                  activeOpacity={0.8}
                  onPress={() => navigation.navigate('AttendanceList')}
                >
                  <Text style={styles.monitorBtnText}>Monitor Attendance</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>

      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight + 10 : 20,
    paddingHorizontal: 20,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    borderBottomWidth: 1,
    borderColor: '#dce3ea',
    paddingHorizontal: 10,
  },
  tickerText: {
    fontSize: 16,
    fontWeight: '300',
    color: '#fff',
    maxWidth: 200,
    marginBottom: 10
  },

  logout: {
    color: '#53e3a6',
    fontWeight: '400',
    textAlign: 'center',
    fontSize: 14,
  },
  logOutBtn: {
    backgroundColor: '#fff',
    padding: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    elevation: 1,
  },

  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },

  loadingText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '500',
    marginTop: 15,
  },

  subLoadingText: {
    color: '#fff',
    fontSize: 14,
    marginTop: 5,
    opacity: 0.8,
  },

  errorText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 15,
  },

  retryBtn: {
    backgroundColor: '#fff',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    elevation: 2,
  },

  retryBtnText: {
    color: '#50a3a2',
    fontSize: 16,
    fontWeight: '500',
  },

  locationStatus: {
    alignItems: 'center',
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
  },

  locationStatusText: {
    color: '#50a3a2',
    fontSize: 14,
    fontWeight: '500',
  },

  locationAccuracy: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 2,
  },

  presentyBtn: {
    backgroundColor: '#fff',
    width: 260,
    padding: 12,
    borderRadius: 8,
    marginTop: 10,
    minHeight: 50,
    justifyContent: 'center',
  },

  presentyActive: {
    backgroundColor: '#ef4444',
  },

  presentyInactive: {
    backgroundColor: '#50a3a2',
  },

  presentyText: {
    color: 'white',
    fontWeight: '300',
    textAlign: 'center',
    fontSize: 18,
  },
  
  PresntyDiv: {
    flexDirection: 'column',
    gap: 10,
    marginTop: 20,
    alignItems: 'center',
  },

  timerContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    marginTop: 5,
  },

  timerText: {
    color: '#ef4444',
    fontWeight: '600',
    fontSize: 16,
  },

  divSelect: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 25,
  },

  divBtn: {
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginHorizontal: 8,
    borderRadius: 10,
    elevation: 1,
  },

  active: {
    backgroundColor: '#202224',
    borderColor: '##f2f2f2',
  },

  inactive: {
    backgroundColor: '#f2f2f2',
    borderColor: '#cbd5e1',
    opacity: 0.8,
  },
  qrLabel: {
    marginTop: 15,
    fontSize: 16,
    color: '#1f2937',
    fontWeight: '500',
  },

  monitorBtn: {
    backgroundColor: '#fff',
    width: 260,
    padding: 12,
    borderRadius: 8,
    marginTop: 10,
  },

  monitorBtnText: {
    color: '#53e3a6',
    fontWeight: '300',
    textAlign: 'center',
    fontSize: 18,
  },
});