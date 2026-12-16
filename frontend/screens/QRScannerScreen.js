import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import AnimatedBubbles from '../components/AnimatedBubbles';
import {
  View, Text, StyleSheet, SafeAreaView, ActivityIndicator,
  TouchableOpacity, Alert, Dimensions
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import api, { errorMessage } from '../config/api';
import Toast from 'react-native-toast-message';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { THEME, getIconColor, getBorderColor } from '../theme/theme2';
import useCameraControls from '../hooks/useCameraControls';
import useStudentRegistration from '../hooks/useStudentRegistration';
import { captureFacePhoto } from '../utils/imageUtils';
import { getLocation } from '../utils/location';
const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

const LOCATION_MAX_AGE = 2 * 60 * 1000;

// Both QR and face attendance are one request. The server checks everything:
// the class, the time limit, the distance, the QR code and the face.
export default function QRScannerScreen() {
  const { sessionId, teacherName, subject } = useRoute().params || {};
  const navigation = useNavigation();
  const [permission, requestPermission] = useCameraPermissions();
  const { cameraRef, facing, cameraReady, cameraKey, remountCamera, toggleFacing } = useCameraControls();
  const faceStatus = useStudentRegistration();
  const [location, setLocation] = useState(null);
  const [locationState, setLocationState] = useState('loading'); // loading | ready | denied | failed
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // the scanner fires faster than state updates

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
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [permission?.granted]);

  useEffect(() => {
    loadLocation().catch((error) => Toast.show({ type: 'error', text1: error.message }));
  }, [loadLocation]);

  const locationToSend = async () => {
    const recent = location && Date.now() - location.takenAt < LOCATION_MAX_AGE;
    const { latitude, longitude, accuracy, mocked } = recent ? location : await loadLocation();
    return { latitude, longitude, accuracy, mocked };
  };

  const onMarked = (data) => {
    Toast.show({
      type: 'success',
      text1: 'Attendance Marked!',
      text2: `${data.name} | ${data.subject}`,
      visibilityTime: 4000,
    });
    navigation.popTo('SelectClass');
  };

  // True if trying again cannot help, so the student goes back to the class list.
  const leaveIfFinished = (error) => {
    if (![404, 409, 410].includes(error.response?.status)) return false;
    Toast.show({ type: 'info', text1: errorMessage(error), visibilityTime: 4000 });
    navigation.popTo('SelectClass');
    return true;
  };

  const takeFacePhoto = async () => {
    if (busyRef.current || !cameraRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const photo = await captureFacePhoto(cameraRef, facing);
      const { data } = await api.post('/students/face-attendance', {
        sessionId,
        imageData: photo.base64,
        location: await locationToSend(),
      });
      onMarked(data);
    } catch (error) {
      if (!leaveIfFinished(error)) {
        Alert.alert(
          'Attendance not marked',
          `${errorMessage(error)}\n\nTips:\n• Ensure good lighting\n• Face the camera directly\n• Keep your face centered`,
          [
            { text: 'Try Again', onPress: remountCamera },
            { text: 'Use QR Code', onPress: toggleFacing },
          ]
        );
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleBarcodeScanned = async ({ data }) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      let qr = null;
      try { qr = JSON.parse(data); } catch { /* not our QR code */ }
      if (!qr?.sessionId || !qr?.code) throw new Error('This is not an attendance QR code');
      if (qr.sessionId !== sessionId) throw new Error('This QR code is for a different class');

      const response = await api.post('/students/scan', {
        sessionId,
        code: qr.code,
        location: await locationToSend(),
      });
      onMarked(response.data);
    } catch (error) {
      if (!leaveIfFinished(error)) Toast.show({ type: 'error', text1: errorMessage(error) });
    } finally {
      setBusy(false);
      // Short pause, so one bad code is not sent again and again
      setTimeout(() => { busyRef.current = false; }, 2500);
    }
  };

  if (!permission) {
    return <ActivityIndicator size="large" style={{ marginTop: 50 }} />;
  }

  const captureDisabled =
    busy || !cameraReady || locationState !== 'ready' || faceStatus === 'missing' || faceStatus === 'checking';

  if (!permission.granted) {
    return (
      <LinearGradient colors={THEME.gradientColors} style={styles.container}>
        <SafeAreaView style={styles.center}>
          <Ionicons name="camera-outline" size={80} color={getIconColor()} />
          <Text style={styles.permissionTitle}>Camera Access Required</Text>
          <Text style={styles.permissionMessage}>
            We need camera access for QR scanning and face recognition attendance.
          </Text>
          <TouchableOpacity onPress={requestPermission} style={styles.permissionButton}>
            <Text style={styles.grantText}>Grant Camera Permission</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  if (locationState === 'denied') {
    return (
      <LinearGradient colors={THEME.gradientColors} style={styles.container}>
        <SafeAreaView style={styles.center}>
          <Ionicons name="location-outline" size={80} color={getIconColor()} />
          <Text style={styles.permissionTitle}>Location Access Required</Text>
          <Text style={styles.permissionMessage}>
            Location access is required for attendance marking and proximity verification.
          </Text>
          <TouchableOpacity
            onPress={() => loadLocation().catch(() => {})}
            style={styles.permissionButton}
          >
            <Text style={styles.grantText}>Grant Location Permission</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={THEME.gradientColors}
      style={styles.container}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      <AnimatedBubbles />
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.navigationButtons}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={18} color={getIconColor()} />
              <Text style={styles.backButtonText}>Back</Text>
            </TouchableOpacity>

            <View style={styles.brandContainer}>
              <Text style={styles.brandTitle}>ATTENDIFY</Text>
              <Text style={styles.brandSubtitle}>PROFESSIONAL</Text>
            </View>

            {faceStatus === 'missing' && (
              <TouchableOpacity
                onPress={() => navigation.navigate('Face')}
                style={styles.backButton}
              >
                <Ionicons name="person-add" size={18} color={getIconColor()} />
                <Text style={styles.backButtonText}>Register</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <View style={styles.titleSection}>
              <View style={styles.titleContainer}>
                <Ionicons
                  name={facing === 'front' ? 'scan' : 'qr-code'}
                  size={22}
                  color={getIconColor()}
                />
                <Text style={styles.title}>
                  {facing === 'front' ? 'Face Recognition' : 'QR Code Scanner'}
                </Text>
              </View>
            </View>

            {faceStatus === 'checking' ? (
              <View style={styles.statusIndicator}>
                <ActivityIndicator size="small" color="white" />
                <Text style={styles.statusText}>Verifying registration...</Text>
              </View>
            ) : (
              <View style={[styles.statusIndicator, faceStatus === 'registered' ? styles.statusSuccess : styles.statusWarning]}>
                <Ionicons
                  name={faceStatus === 'registered' ? "shield-checkmark" : "alert-circle"}
                  size={16}
                  color="white"
                />
                <Text style={styles.statusText}>
                  {{ registered: 'Face Registered', missing: 'Registration Required', unknown: 'Status Unknown' }[faceStatus]}
                </Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.titleSection}>
          <Text style={styles.title}>Attendance For: {subject || 'Unknown Subject'}</Text>
          <Text style={styles.teacherName}>Teacher: {teacherName
                                                    ? teacherName.charAt(0).toUpperCase() +teacherName.slice(1)
                                                    : ''}</Text>
        </View>

        {/* Location Status */}
        {locationState === 'loading' ? (
          <View style={styles.locationStatus}>
            <ActivityIndicator size="small" color={getIconColor()} />
            <Text style={styles.locationText}>Acquiring location for verification...</Text>
          </View>
        ) : locationState === 'ready' ? (
          <View style={styles.locationStatus}>
            <Ionicons name="checkmark-circle" size={14} color="#4CAF50" />
            <Text style={styles.locationText}>Location acquired - Server Will Verify Proxy Attendence</Text>
          </View>
        ) : (
          <View style={styles.locationStatus}>
            <Ionicons name="warning" size={14} color="#FF5252" />
            <Text style={styles.locationText}>Location required for attendance</Text>
          </View>
        )}

        {/* Camera Section */}
        <View style={styles.mainContent}>
            <View style={styles.cameraSection}>
              <View style={styles.cameraContainer}>
                {cameraReady ? (
                  <CameraView
                    key={cameraKey}
                    ref={cameraRef}
                    style={styles.camera}
                    facing={facing}
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={facing === 'back' ? handleBarcodeScanned : undefined}
                  />
                ) : (
                  <View style={[styles.camera, styles.cameraLoading]}>
                    <ActivityIndicator size="large" color="white" />
                    <Text style={styles.cameraLoadingText}>Initializing camera...</Text>
                  </View>
                )}

                {/* Camera Controls */}
                <View style={styles.cameraOverlay}>
                  <TouchableOpacity
                    style={styles.switchButton}
                    onPress={toggleFacing}
                    disabled={!cameraReady || busy}
                  >
                    <Ionicons name="camera-reverse" size={24} color="white" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.locationButton}
                    onPress={() => loadLocation().catch((error) => Toast.show({ type: 'error', text1: error.message }))}
                    disabled={locationState === 'loading'}
                  >
                    <Ionicons
                      name={locationState === 'loading' ? "refresh" : "location"}
                      size={20}
                      color="white"
                    />
                  </TouchableOpacity>

                  {/* Face capture button */}
                  {facing === 'front' && (
                    <TouchableOpacity
                      style={[
                        styles.captureButton,
                        captureDisabled && styles.captureButtonDisabled
                      ]}
                      onPress={takeFacePhoto}
                      disabled={captureDisabled}
                    >
                      {busy ? (
                        <ActivityIndicator size="large" color="white" />
                      ) : locationState === 'loading' ? (
                        <>
                          <View style={{flexDirection:'row', alignItems:'center', justifyContent:'center', gap:6}}>
                          <Text style={styles.captureButtonText}>Getting Location...</Text>
                             <ActivityIndicator size="small" color="white" />
                          </View>
                         
                        </>
                      ) : (
                        <Ionicons name="camera" size={32} color="white" />
                      )}
                    </TouchableOpacity>
                  )}

                  {/* Scanner Guides */}
                  {facing === 'back' ? (
                    <View style={styles.qrGuide}>
                      <View style={styles.qrFrame} />
                      <Text style={styles.guideText}>Align QR code within frame</Text>
                    </View>
                  ) : (
                    <View style={styles.faceGuide}>
                      <View style={styles.faceFrame} />
                    </View>
                  )}
                </View>
              </View>
            </View>
        </View>

        {/* Bottom Section */}
        <View style={styles.bottomSection}>
          <View style={styles.modeIndicator}>
            <Ionicons
              name={facing === 'front' ? 'scan' : 'qr-code'}
              size={14}
              color="#667eea"
            />
            <Text style={styles.modeText}>
              {facing === 'front' ? 'Face Recognition Active' : 'QR Scanner Active'}
            </Text>
          </View>
          <View style={styles.securityInfo}>
            <Ionicons name="shield-checkmark" size={12} color="rgba(255,255,255,0.7)" />
            <Text style={styles.securityText}>Location Verification is Server Side</Text>
          </View>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingTop: 40,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 30,
  },
  loadingText: {
    color: 'white',
    marginTop: 16,
    fontSize: 16,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 15,
    alignItems: 'center',
  },
  navigationButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 20,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 6,
  },
  backButtonText: {
    color: THEME.textColor,
    fontSize: 13,
    fontWeight: '600',
  },
  brandContainer: {
    alignItems: 'center',
  },
  brandTitle: {
    color: THEME.textColor,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  brandSubtitle: {
    color: THEME.textSecondary,
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: -2,
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  titleSection: {
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    color: THEME.textColor,
    textAlign: 'center',
  },
  teacherName: {
    fontSize: 14,
    fontWeight: '500',
    color: THEME.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    gap: 6,
  },
  statusSuccess: {
    backgroundColor: 'rgba(76, 175, 80, 0.25)',
  },
  statusWarning: {
    backgroundColor: 'rgba(255, 82, 82, 0.25)',
  },
  statusText: {
    color: THEME.textColor,
    fontSize: 12,
    fontWeight: '600',
  },
  mainContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    justifyContent: 'flex-start',
  },
  locationStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: 15,
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    gap: 6,
  },
  locationText: {
    color: THEME.textColor,
    fontSize: 12,
    fontWeight: '500',
  },
  cameraSection: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  cameraContainer: {
    width: screenWidth * 0.9,
    height: screenHeight * 0.4,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#000',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  camera: {
    flex: 1,
  },
  cameraLoading: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  cameraLoadingText: {
    color: 'white',
    marginTop: 10,
    fontSize: 14,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  switchButton: {
    position: 'absolute',
    top: 15,
    right: 15,
    padding: 10,
    borderRadius: 25,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.7)' ,
    borderWidth: THEME.isDark ? 0 : 1,
    borderColor: getBorderColor(0.2),
  },
  locationButton: {
    position: 'absolute',
    top: 15,
    left: 15,
    backgroundColor: 'rgba(0,0,0,0.7)',
    padding: 10,
    borderRadius: 25,
    zIndex: 10,
  },
  captureButton: {
    position: 'absolute',
    bottom: 5,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.7)',
    padding: 15,
    borderRadius: 40,
    borderWidth: 3,
    borderColor: 'white',
    zIndex: 10,
  },
  captureButtonDisabled: {
    backgroundColor: 'rgba(128,128,128,0.5)',
    borderColor: 'rgba(255,255,255,0.5)',
    opacity: 0.6,
  },
  captureButtonText: {
    color: 'white',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
  qrGuide: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginTop: -75,
    marginLeft: -75,
    alignItems: 'center',
  },
  faceGuide: {
    position: 'absolute',
    top: '45%',
    left: '50%',
    marginTop: -90,
    marginLeft: -75,
    alignItems: 'center',
  },
  qrFrame: {
    width: 150,
    height: 150,
    borderWidth: 3,
    borderColor: '#4CAF50',
    borderRadius: 12,
    backgroundColor: 'transparent',
  },
  faceFrame: {
    width: 150,
    height: 180,
    borderWidth: 3,
    borderColor: '#667eea',
    borderRadius: 75,
    backgroundColor: 'transparent',
  },
  guideText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.8)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginTop: 15,
  },
  bottomSection: {
    paddingHorizontal: 20,
    paddingBottom: 30,
    paddingTop: 10,
    alignItems: 'center',
  },
  modeIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  modeText: {
    color: '#667eea',
    fontSize: 12,
    fontWeight: '600',
  },
  securityInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 6,
  },
  securityText: {
    color:THEME.textSecondary,
    fontSize: 11,
    fontWeight: '500',
  },
  permissionTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
    marginTop: 20,
    marginBottom: 15,
    textAlign: 'center',
  },
  permissionMessage: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.9)',
    textAlign: 'center',
    marginBottom: 30,
    lineHeight: 24,
  },
  permissionButton: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 25,
    paddingVertical: 12,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  grantText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
});