import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Toast from 'react-native-toast-message';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api, { errorMessage } from '../config/api';
import useCameraControls from '../hooks/useCameraControls';
import useStudentRegistration from '../hooks/useStudentRegistration';
import { captureFacePhoto } from '../utils/imageUtils';
import { getLocation } from '../utils/location';
import CameraPage, { NeedPermission, Shutter } from '../components/CameraPage';
import { Button, Press, Sheet, Tabs, Txt } from '../components/ui';

const LOCATION_MAX_AGE = 2 * 60 * 1000;

function RefreshLocation({ loading, disabled, onPress }) {
  return (
    <Press
      accessibilityLabel="Refresh location"
      onPress={onPress}
      disabled={loading || disabled}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: 22,
        backgroundColor: '#FFFFFF2E',
      }}
    >
      <View style={{ width: 18, alignItems: 'center' }}>
        {loading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="refresh" size={18} color="#FFFFFF" />}
      </View>
      <Txt kind="small" color="#FFFFFF">Location</Txt>
    </Press>
  );
}

// Both QR and face attendance are one request. The server checks everything:
// the class, the time limit, the distance, the QR code and the face.
export default function MarkAttendance() {
  const { sessionId, teacherName, subject } = useRoute().params || {};
  const navigation = useNavigation();
  const camera = useCameraControls();
  const faceStatus = useStudentRegistration();
  const [location, setLocation] = useState(null);
  const [locationState, setLocationState] = useState('loading'); // loading | ready | denied | failed
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const busyRef = useRef(false); // the scanner fires faster than state updates
  const faceMode = camera.facing === 'front';

  const loadLocation = useCallback(async () => {
    setLocationState('loading');
    try {
      const current = { ...(await getLocation()), takenAt: Date.now() };
      setLocation(current);
      setLocationState('ready');
      return current;
    } catch (error) {
      setLocation(null);
      setLocationState(error.denied ? 'denied' : 'failed');
      throw error;
    }
  }, []);

  useEffect(() => {
    loadLocation().catch((error) => Toast.show({ type: 'error', text1: error.message }));
  }, [loadLocation]);

  const refreshLocation = async () => {
    try {
      const { accuracy } = await loadLocation();
      Toast.show({ type: 'success', text1: 'Location updated', text2: `Accurate to about ${Math.round(accuracy)} m` });
    } catch (error) {
      Toast.show({ type: 'error', text1: error.message });
    }
  };

  const locationToSend = async () => {
    const recent = location && Date.now() - location.takenAt < LOCATION_MAX_AGE;
    const { latitude, longitude, accuracy, mocked } = recent ? location : await loadLocation();
    return { latitude, longitude, accuracy, mocked };
  };

  const onMarked = (data) => {
    Toast.show({ type: 'success', text1: 'You are marked present', text2: data.subject, visibilityTime: 4000 });
    navigation.popTo('Student');
  };

  // True if trying again cannot help, so the student goes back to the first page.
  const leaveIfFinished = (error) => {
    if (![404, 409, 410].includes(error.response?.status)) return false;
    Toast.show({ type: 'info', text1: errorMessage(error), visibilityTime: 4000 });
    navigation.popTo('Student');
    return true;
  };

  const takeFacePhoto = async () => {
    if (busyRef.current || !camera.cameraRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const photo = await captureFacePhoto(camera.cameraRef, camera.facing);
      const { data } = await api.post('/students/face-attendance', {
        sessionId,
        imageData: photo.base64,
        location: await locationToSend(),
      });
      onMarked(data);
    } catch (error) {
      if (!leaveIfFinished(error)) setProblem(errorMessage(error));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const onQr = async ({ data }) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      let qr = null;
      try { qr = JSON.parse(data); } catch { /* not our QR code */ }
      if (!qr?.sessionId || !qr?.code) throw new Error('This is not an attendance QR code');
      if (qr.sessionId !== sessionId) throw new Error('This QR code is for a different class');

      const response = await api.post('/students/scan', { sessionId, code: qr.code, location: await locationToSend() });
      onMarked(response.data);
    } catch (error) {
      if (!leaveIfFinished(error)) Toast.show({ type: 'error', text1: errorMessage(error) });
    } finally {
      setBusy(false);
      // Short pause, so one bad code is not sent again and again
      setTimeout(() => { busyRef.current = false; }, 2500);
    }
  };

  const changeMode = (mode) => {
    if (!busyRef.current && (mode === 'face') !== faceMode) camera.toggleFacing();
  };
  const closeProblem = (useQr) => {
    setProblem('');
    if (useQr) camera.toggleFacing();
    else camera.remountCamera();
  };

  if (locationState === 'denied') {
    return (
      <NeedPermission
        icon="location-outline"
        title="Allow your location"
        text="Attendance can only be marked from the classroom. If nothing happens when you tap, allow location in your phone's settings."
        button="Allow location"
        onPress={() => loadLocation().catch(() => {})}
        onBack={() => navigation.goBack()}
      />
    );
  }

  const hint = {
    loading: { icon: 'location-outline', text: 'Finding your location...' },
    failed: { icon: 'warning-outline', text: 'Your location was not found. Turn on GPS.' },
  }[locationState] || (busy
    ? { text: 'Checking...' }
    : { text: faceMode ? 'Fit your face in the shape, in good light' : "Point at your teacher's QR code" });

  return (
    <CameraPage
      title={subject || 'Mark attendance'}
      subtitle={teacherName}
      camera={camera}
      onQr={onQr}
      onBack={() => navigation.goBack()}
      hint={hint}
      action={<RefreshLocation loading={locationState === 'loading'} disabled={busy} onPress={refreshLocation} />}
    >
      <Tabs
        dark
        options={[{ value: 'face', label: 'Face' }, { value: 'qr', label: 'QR code' }]}
        value={faceMode ? 'face' : 'qr'}
        onChange={changeMode}
      />
      <View style={{ minHeight: 80, justifyContent: 'center' }}>
        {locationState === 'failed' ? (
          <Button title="Find my location again" icon="refresh" onPress={() => loadLocation().catch(() => {})} />
        ) : !faceMode ? (
          <Txt color="#D9D9E0" center>The code is read by itself. You do not have to tap.</Txt>
        ) : faceStatus === 'missing' ? (
          <Button title="Register your face first" icon="happy-outline" onPress={() => navigation.navigate('Face')} />
        ) : (
          <Shutter
            onPress={takeFacePhoto}
            busy={busy}
            loading={locationState === 'loading'}
            disabled={!camera.cameraReady || faceStatus === 'checking'}
          />
        )}
      </View>

      <Sheet
        open={Boolean(problem)}
        title="Attendance not marked"
        text={`${problem}\n\nFace the camera straight, in good light, with nothing covering your face.`}
        onClose={() => closeProblem(false)}
      >
        <Button title="Try again" onPress={() => closeProblem(false)} />
        <Button title="Use the QR code" kind="plain" onPress={() => closeProblem(true)} />
      </Sheet>
    </CameraPage>
  );
}
