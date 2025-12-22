import React, { useEffect, useState, useRef } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import AnimatedBubbles from '../components/AnimatedBubbles';
import {
  View, Text, StyleSheet, SafeAreaView, ActivityIndicator,
  TouchableOpacity, Alert, Dimensions
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from '../config/api';
import axiosPy from '../config/pyapi';
import Toast from 'react-native-toast-message';
import { useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
const { width: screenWidth, height: screenHeight } = Dimensions.get('window');
import { useRoute } from '@react-navigation/native';
import { THEME } from './theme2';

export default function QRScannerScreen() {
  const route = useRoute();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [student, setStudent] = useState(null);
  const [blocked, setBlocked] = useState(false);
  const [blockTime, setBlockTime] = useState(null);
  const [scanError, setScanError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [facing, setFacing] = useState('front');
  const [location, setLocation] = useState(null);
  const [locationPermission, setLocationPermission] = useState(null);
  const [loadingLocation, setLoadingLocation] = useState(true);
  const [isTakingPhoto, setIsTakingPhoto] = useState(false);
  const [hasFaceRegistered, setHasFaceRegistered] = useState(false);
  const [checkingFaceStatus, setCheckingFaceStatus] = useState(false);
  const [cameraKey, setCameraKey] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [sessionData, setSessionData] = useState(null);
  const [validatingSession, setValidatingSession] = useState(true);
  const cameraRef = useRef(null);
  const navigation = useNavigation();
  const [retryCount, setRetryCount] = useState(0);
  const [fetchError, setFetchError] = useState(null);
  const MAX_RETRIES = 3;
  const RETRY_DELAY = 2000; // 2 seconds between retries
  
  const { division, department, sessionId, teacherName, subject } = route.params || {};

  useEffect(() => {
    if (!sessionId || !division || !department) {
      Toast.show({
        type: 'error',
        text1: 'Invalid Session',
        text2: 'Missing session information. Please select a class again.',
        visibilityTime: 3000
      });
      
      setTimeout(() => {
        navigation.replace('SelectClass');
      }, 2000);
      return;
    }
  
    const checkBlocked = async () => {
      const blockedUntil = await AsyncStorage.getItem('blockedUntil');
      if (blockedUntil && Date.now() < parseInt(blockedUntil)) {
        setBlocked(true);
        const remaining = parseInt(blockedUntil) - Date.now();
        setBlockTime(Math.ceil(remaining / 60000));
        setTimeout(() => setBlocked(false), remaining);
      } else {
        await AsyncStorage.removeItem('blockedUntil');
        setBlocked(false);
      }
    };
  
    const loadStudent = async () => {
      const id = await AsyncStorage.getItem('studentId');
      if (!id) {
        navigation.replace('Auth');
        return;
      }
      try {
        const res = await axios.get(`/students/${id}`);
        setStudent(res.data);
        await checkFaceRegistrationStatus(id);
      } catch (error) {
        console.error('Error loading student:', error);
        Toast.show({
          type: 'error',
          text1: 'Error loading student data',
          visibilityTime: 3000
        });
        
        setTimeout(() => {
          navigation.replace('Auth');
        }, 2000);

        const fetchSessionData = async (attemptNumber = 1) => {
          try {
            setValidatingSession(true);
            setFetchError(null);
            
            console.log(`📡 Attempt ${attemptNumber}/${MAX_RETRIES}: Fetching session data for:`, sessionId);
            
            // Add timeout to the request (10 seconds)
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);
            
            const response = await axios.get(`/teachers/session/${sessionId}`, {
              signal: controller.signal
            });
            
            clearTimeout(timeoutId);
            
            if (!response.data) {
              throw new Error('Empty response from server');
            }
        
            console.log('✅ Session data loaded successfully:', response.data);
            
            // Validate required fields
            if (!response.data.subject || !response.data.teacherId) {
              throw new Error('Session data is incomplete (missing subject or teacherId)');
            }
        
            setSessionData(response.data);
            
            // Validate session is still active
            console.log('🔍 Validating session status...');
            
            const validationController = new AbortController();
            const validationTimeoutId = setTimeout(() => validationController.abort(), 10000);
            
            const validationRes = await axios.get(`/teachers/validate-session-again/${sessionId}`, {
              signal: validationController.signal
            });
            
            clearTimeout(validationTimeoutId);
            
            if (!validationRes.data.presentyActive) {
              Toast.show({ 
                type: 'error', 
                text1: 'Session Expired',
                text2: 'This session is no longer active',
                visibilityTime: 4000
              });
              
              // Wait a bit before redirecting
              setTimeout(() => {
                navigation.replace('SelectClass');
              }, 2000);
              return;
            }
        
            console.log('✅ Session validation successful');
            setRetryCount(0); // Reset retry count on success
            
          } catch (error) {
            console.error(`❌ Attempt ${attemptNumber} failed:`, error.message);
            
            // Handle abort/timeout errors
            if (error.name === 'AbortError') {
              setFetchError('Request timed out');
            } else if (error.response) {
              // Server responded with error
              setFetchError(`Server error: ${error.response.status}`);
            } else if (error.request) {
              // Request made but no response
              setFetchError('No response from server');
            } else {
              setFetchError(error.message);
            }
            
            // Retry logic
            if (attemptNumber < MAX_RETRIES) {
              console.log(`⏳ Retrying in ${RETRY_DELAY/1000} seconds... (${attemptNumber}/${MAX_RETRIES})`);
              
              Toast.show({
                type: 'info',
                text1: 'Connection Issue',
                text2: `Retrying... (${attemptNumber}/${MAX_RETRIES})`,
                visibilityTime: 2000
              });
              
              setRetryCount(attemptNumber);
              
              // Wait before retrying
              await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
              
              // Recursive retry
              return fetchSessionData(attemptNumber + 1);
              
            } else {
              // All retries exhausted
              console.error('❌ All retry attempts failed');
              
              Toast.show({
                type: 'error',
                text1: 'Connection Failed',
                text2: `Unable to load session after ${MAX_RETRIES} attempts. Please check your connection.`,
                visibilityTime: 5000
              });
              
              // Give user more time to see the error before redirecting
              setTimeout(() => {
                navigation.replace('SelectClass');
              }, 3000);
            }
            
          } finally {
            setValidatingSession(false);
          }
        };
      }
    };
  
    const setupPermissions = async () => {
      await requestPermission();
  
      const { status } = await Location.requestForegroundPermissionsAsync();
      setLocationPermission(status === 'granted');
  
      if (status === 'granted') {
        await getCurrentLocation();
      } else {
        setLoadingLocation(false);
        Toast.show({
          type: 'error',
          text1: 'Location permission required for attendance marking',
          visibilityTime: 3000
        });
      }
    };
  
    // Run all initialization tasks
    checkBlocked();
    loadStudent();
    fetchSessionData(); // This will now auto-retry
    setupPermissions();
  
    const timer = setTimeout(() => {
      setCameraReady(true);
    }, 500);
  
    return () => {
      clearTimeout(timer);
    };
  }, [sessionId, division, department]);

  const checkFaceRegistrationStatus = async (studentId) => {
    try {
      setCheckingFaceStatus(true);
      const response = await axiosPy.get(`/face/check-registration/${studentId}`);
      setHasFaceRegistered(response.data.has_registration);
      // console.log("Backend returned:", response.data)
    
    } catch (error) {
      console.log('Error checking face registration:', error);
      setHasFaceRegistered(false);
    } finally {
      setCheckingFaceStatus(false);
    }
  };

  const getCurrentLocation = async () => {
    try {
      setLoadingLocation(true);
      const currentLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        timeout: 10000,
      });
      setLocation(currentLocation);
      // console.log('Current location acquired:', currentLocation.coords);
    } catch (error) {
      console.log('Error getting location:', error);
      Toast.show({
        type: 'error',
        text1: 'Failed to get current location'
      });
    } finally {
      setLoadingLocation(false);
    }
  };

  const restartCamera = () => {
    setCameraKey(prev => prev + 1);
    setCameraReady(false);
    setTimeout(() => {
      setCameraReady(true);
    }, 100);
  };

  const toggleCameraFacing = () => {
    const newFacing = facing === 'back' ? 'front' : 'back';
    setFacing(newFacing);
    restartCamera();
  };

  const takeFacePhoto = async () => {
    if (!cameraRef.current || isTakingPhoto || blocked || !cameraReady) return;

    if (!hasFaceRegistered) {
      Toast.show({
        type: 'error',
        text1: 'Face Not Registered',
        text2: 'Please register your face first in Face Registration'
      });
      return;
    }

    if (loadingLocation) {
      Toast.show({
        type: 'error',
        text1: 'Please wait',
        text2: 'Location is still being acquired...'
      });
      return;
    }

    if (!location) {
      Toast.show({
        type: 'error',
        text1: 'Location Required',
        text2: 'Unable to get your location. Please try again.'
      });
      return;
    }

    try {
      setIsTakingPhoto(true);

      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.9,
        base64: true,
        skipProcessing: false,
      });

      await verifyFaceForAttendance(photo.base64);

    } catch (error) {
      console.log('Error taking face photo:', error);
      Toast.show({
        type: 'error',
        text1: 'Camera Error',
        text2: 'Failed to capture image'
      });
      restartCamera();
    } finally {
      setIsTakingPhoto(false);
    }
  };

  const verifyFaceForAttendance = async (base64Image) => {
    try {
      const studentId = await AsyncStorage.getItem('studentId');
      const deviceId = await AsyncStorage.getItem('deviceId');
  
      if (!studentId || !location || !sessionData) {
        Toast.show({
          type: 'error',
          text1: 'Error',
          text2: 'Missing required data for attendance'
        });
        return;
      }
  
      // ✅ Validate sessionData has required fields
      if (!sessionData.subject || !sessionData.teacherId) {
        Toast.show({
          type: 'error',
          text1: 'Invalid Session',
          text2: 'Session is missing required data'
        });
        return;
      }
  
      Toast.show({
        type: 'info',
        text1: 'Verifying Face...',
        text2: 'Please wait while we verify your identity'
      });
  
      // Server-side validation with location verification
      const validationData = await validateSessionWithLocation(
        sessionId, 
        location.coords
      );
  
      if (!validationData.success) {
        Toast.show({
          type: 'error',
          text1: 'Validation Failed',
          text2: validationData.message
        });
        return;
      }
  
      // Continue with face verification
      const response = await axiosPy.post('/face/verify-attendance', {
        imageData: base64Image,
        studentId: studentId,
      });
  
      if (response.data.success) {
        if (response.data.student.studentId !== studentId) {
          Toast.show({
            type: 'error',
            text1: 'Security Alert',
            text2: 'Face verification mismatch detected'
          });
          restartCamera();
          return;
        }
  
        // ✅ FIXED: Map sessionData._id to sessionId and include all fields
        console.log('📤 Sending face attendance data:', {
          studentId: studentId,
          sessionData: {
            sessionId: sessionData._id || sessionId,  // ✅ Use _id from sessionData
            division: division || sessionData.division,
            year: student.year,
            subject: sessionData.subject,             // ✅ From sessionData
            teacherId: sessionData.teacherId          // ✅ From sessionData
          }
        });
  
        await axios.post('/students/face-attendance', {
          studentId: studentId,
          deviceId: deviceId,
          sessionData: {
            sessionId: sessionData._id || sessionId,  // ✅ Use _id from sessionData
            division: division || sessionData.division,
            year: student.year,
            subject: sessionData.subject,             // ✅ Now included
            teacherId: sessionData.teacherId          // ✅ Now included
          },
          studentLocation: {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            timestamp: Date.now()
          }
        });
  
        console.log('✅ Face attendance marked successfully');
  
        Toast.show({
          type: 'success',
          text1: 'Attendance Marked Successfully!',
          text2: `Verified: ${response.data.student.name} | Subject: ${sessionData.subject}`,
          visibilityTime: 4000
        });
  
        setTimeout(() => {
          navigation.replace('SelectClass');
        }, 2000);
  
      } else {
        let errorTitle = 'Face Verification Failed';
        let errorMessage = response.data.message || 'Your face does not match the registered face';
  
        if (response.data.distance && response.data.threshold) {
          const confidencePercent = ((1 - response.data.distance) * 100).toFixed(1);
          errorMessage += `\n\nVerification Score: ${confidencePercent}%\nRequired: 60%+`;
        }
  
        Alert.alert(
          errorTitle,
          errorMessage + '\n\nTips:\n• Ensure good lighting\n• Face the camera directly\n• Remove glasses if possible\n• Keep face centered',
          [
            { text: 'Try Again', onPress: () => restartCamera() }
          ]
        );
      }
    } catch (error) {
      console.error('❌ Face verification error:', error);
      console.error('Error response:', error.response?.data);
      
      let errorTitle = 'Verification Failed';
      let errorMessage = 'Unable to verify your face. Please try again.';
  
      if (error.response && error.response.data) {
        errorMessage = error.response.data.message || errorMessage;
      }
  
      Alert.alert(
        errorTitle,
        errorMessage,
        [
          { text: 'Try Again', onPress: () => restartCamera() },
          { text: 'Use QR Code', onPress: () => setFacing('back') }
        ]
      );
    }
  };

  const validateSessionWithLocation = async (sessionId, studentLocation) => {
    try {
      // console.log('Validating session with location:', studentLocation);
      
      const validationRes = await axios.get(`/teachers/validate-session/${sessionId}`, {
        params: {
          studentLat: studentLocation.latitude,
          studentLng: studentLocation.longitude
        }
      });
      
      // console.log('Server validation response:', validationRes.data);

      if (!validationRes.data.presentyActive) {
        return {
          success: false,
          message: 'Session is no longer active'
        };
      }

      // Server-side distance verification
      if (validationRes.data.serverSideDistance !== null && !validationRes.data.withinServerRange) {
        return {
          success: false,
          message: `You are ${validationRes.data.serverSideDistance}m away. Move within ${validationRes.data.maxAllowedDistance}m of the teacher`
        };
      }

      return {
        success: true,
        data: validationRes.data
      };

    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Validation Error',
        text2: error.message || 'Failed to validate session with location'
      });
      console.error('Error validating session with location:', error);
      return {
        success: false,
        message: 'Failed to validate session'
      };
    }
  };

  
// Add this near the top where you handle QR scanning
// ✅ COMPLETE FIXED VERSION - QR Scanner with correct field mapping

const handleBarcodeScanned = async ({ data }) => {
  if (scanned || blocked || facing === 'front') return;

  try {
    if (!data || typeof data !== 'string' || !data.startsWith('{')) {
      Toast.show({ type: 'error', text1: 'Invalid QR format' });
      return;
    }

    setScanned(true);

    let qr;
    try {
      qr = JSON.parse(data);
      console.log('✅ Scanned QR data:', qr);
      console.log('QR Fields:', {
        sessionId: qr._id,
        subject: qr.subject,
        teacherId: qr.teacherId,
        division: qr.division,
        year: qr.year
      });
    } catch (err) {
      Toast.show({ type: 'error', text1: 'QR data corrupted' });
      setScanned(false);
      return;
    }

    // ✅ Validate QR has all required fields
    if (!qr._id || !qr.subject || !qr.teacherId || !qr.division || !qr.year) {
      Toast.show({ 
        type: 'error', 
        text1: 'Invalid QR Code',
        text2: 'QR code is missing required data'
      });
      setScanned(false);
      return;
    }

    if (!student || !location) {
      Toast.show({ 
        type: 'error', 
        text1: loadingLocation ? 'Loading location...' : 'Student data not loaded' 
      });
      setScanned(false);
      return;
    }

    // ✅ FIXED: Use qr._id instead of qr.sessionId
    if (qr._id !== sessionId) {
      Toast.show({ 
        type: 'error', 
        text1: 'Invalid QR Code',
        text2: 'This QR code is for a different session'
      });
      setScanned(false);
      return;
    }

    if (student.year !== qr.year || student.division !== qr.division) {
      Toast.show({ 
        type: 'error', 
        text1: 'Student verification failed',
        text2: 'Year or division mismatch'
      });
      setTimeout(() => setScanned(false), 3000);
      return;
    }

    // Server-side validation with location
    const validationResult = await validateSessionWithLocation(sessionId, location.coords);
    if (!validationResult.success) {
      Toast.show({
        type: 'error',
        text1: 'Validation Failed',
        text2: validationResult.message
      });
      setScanned(false);
      return;
    }

    // Check cooldown
    const blockedUntil = await AsyncStorage.getItem('blockedUntil');
    if (blockedUntil && Date.now() < parseInt(blockedUntil)) {
      const mins = Math.ceil((parseInt(blockedUntil) - Date.now()) / 60000);
      Toast.show({ type: 'error', text1: `Wait ${mins} min(s) before next scan` });
      setScanned(false);
      return;
    }

    // ✅ FIXED: Correctly map QR fields to backend expectations
    console.log('📤 Sending attendance data:', {
      studentId: student._id,
      qrData: {
        sessionId: qr._id,        // ✅ Map _id to sessionId
        division: qr.division,
        year: qr.year,
        subject: qr.subject,      // ✅ From QR
        teacherId: qr.teacherId   // ✅ From QR
      }
    });

    const res = await axios.post('/students/scan', {
      studentId: student._id,
      qrData: {
        sessionId: qr._id,        // ✅ Map _id to sessionId
        division: qr.division,
        year: qr.year,
        subject: qr.subject,      // ✅ Now included
        teacherId: qr.teacherId   // ✅ Now included
      },
      studentLocation: {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        timestamp: Date.now()
      },
      deviceId: await AsyncStorage.getItem('deviceId')
    });

    console.log('✅ Attendance marked successfully:', res.data);

    Toast.show({ 
      type: 'success', 
      text1: 'Attendance Marked!',
      text2: `Subject: ${qr.subject}`,
      visibilityTime: 3000
    });

    setTimeout(() => {
      navigation.replace('SelectClass');
    }, 2000);

  } catch (err) {
    console.error('❌ Scan error:', err);
    console.error('Error response:', err.response?.data);
    
    Toast.show({ 
      type: 'error', 
      text1: err.response?.data?.message || 'Scan failed',
      text2: 'Please try again'
    });
    setScanned(false);
  }
};


  if (!permission) {
    return <ActivityIndicator size="large" style={{ marginTop: 50 }} />;
  }

  if (!permission.granted) {
    return (
      <LinearGradient colors={THEME.gradientColors} style={styles.container}>
        <SafeAreaView style={styles.center}>
          <Ionicons name="camera-outline" size={80} color="white" />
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

  if (!locationPermission) {
    return (
      <LinearGradient colors={THEME.gradientColors} style={styles.container}>
        <SafeAreaView style={styles.center}>
          <Ionicons name="location-outline" size={80} color="white" />
          <Text style={styles.permissionTitle}>Location Access Required</Text>
          <Text style={styles.permissionMessage}>
            Location access is required for attendance marking and proximity verification.
          </Text>
          <TouchableOpacity
            onPress={() => Location.requestForegroundPermissionsAsync()}
            style={styles.permissionButton}
          >
            <Text style={styles.grantText}>Grant Location Permission</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  if (validatingSession) {
    return (
      <LinearGradient colors={THEME.gradientColors} style={styles.container}>
        <SafeAreaView style={styles.center}>
          <ActivityIndicator size="large" color="white" />
          <Text style={styles.loadingText}>
            {retryCount > 0 
              ? `Retrying connection... (${retryCount}/${MAX_RETRIES})` 
              : 'Validating session...'}
          </Text>
          {fetchError && (
            <Text style={[styles.loadingText, { fontSize: 12, marginTop: 8, opacity: 0.7 }]}>
              Error: {fetchError}
            </Text>
          )}
          <Text style={[styles.loadingText, { fontSize: 12, marginTop: 16, opacity: 0.6 }]}>
            Please wait, this may take a moment...
          </Text>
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
              onPress={() => navigation.navigate('SelectClass')}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={18} color="white" />
              <Text style={styles.backButtonText}>Back</Text>
            </TouchableOpacity>

            <View style={styles.brandContainer}>
              <Text style={styles.brandTitle}>ATTENDIFY</Text>
              <Text style={styles.brandSubtitle}>PROFESSIONAL</Text>
            </View>

            {!hasFaceRegistered && (
              <TouchableOpacity
                onPress={() => navigation.navigate('Face')}
                style={styles.backButton}
              >
                <Ionicons name="person-add" size={18} color="white" />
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
                  color="white"
                />
                <Text style={styles.title}>
                  {facing === 'front' ? 'Face Recognition' : 'QR Code Scanner'}
                </Text>
              </View>
            </View>

            {checkingFaceStatus ? (
              <View style={styles.statusIndicator}>
                <ActivityIndicator size="small" color="white" />
                <Text style={styles.statusText}>Verifying registration...</Text>
              </View>
            ) : (
              <View style={[styles.statusIndicator, hasFaceRegistered ? styles.statusSuccess : styles.statusWarning]}>
                <Ionicons
                  name={hasFaceRegistered ? "shield-checkmark" : "alert-circle"}
                  size={16}
                  color="white"
                />
                <Text style={styles.statusText}>
                  {hasFaceRegistered ? 'Verified Student' : 'Registration Required'}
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
        {loadingLocation ? (
          <View style={styles.locationStatus}>
            <ActivityIndicator size="small" color="white" />
            <Text style={styles.locationText}>Acquiring location for verification...</Text>
          </View>
        ) : location ? (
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
          {blocked ? (
            <View style={styles.blockedContainer}>
              <View style={styles.blockedIcon}>
                <Ionicons name="time" size={48} color="#FF5252" />
              </View>
              <Text style={styles.blockedText}>Access Temporarily Restricted</Text>
              {blockTime && <Text style={styles.blockedSubtext}>Please wait {blockTime} more minute(s)</Text>}
            </View>
          ) : (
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
                    onCameraReady={() => console.log('Camera ready')}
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
                    onPress={toggleCameraFacing}
                    disabled={!cameraReady}
                  >
                    <Ionicons name="camera-reverse" size={24} color="white" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.locationButton}
                    onPress={getCurrentLocation}
                    disabled={loadingLocation}
                  >
                    <Ionicons
                      name={loadingLocation ? "refresh" : "location"}
                      size={20}
                      color="white"
                    />
                  </TouchableOpacity>

                  {/* Face capture button */}
                  {facing === 'front' && (
                    <TouchableOpacity
                      style={[
                        styles.captureButton,
                        (isTakingPhoto || !hasFaceRegistered || !cameraReady || loadingLocation || !location) && styles.captureButtonDisabled
                      ]}
                      onPress={takeFacePhoto}
                      disabled={isTakingPhoto || !hasFaceRegistered || !cameraReady || loadingLocation || !location}
                    >
                      {isTakingPhoto ? (
                        <ActivityIndicator size="large" color="white" />
                      ) : loadingLocation ? (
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
          )}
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
    color: 'white',
    fontSize: 13,
    fontWeight: '600',
  },
  brandContainer: {
    alignItems: 'center',
  },
  brandTitle: {
    color: 'white',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  brandSubtitle: {
    color: 'rgba(255,255,255,0.8)',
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
    color: 'white',
    textAlign: 'center',
  },
  teacherName: {
    fontSize: 14,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.8)',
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
    color: 'white',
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
    color: 'white',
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
    backgroundColor: 'rgba(0,0,0,0.7)',
    padding: 10,
    borderRadius: 25,
    zIndex: 10,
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
  blockedContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    padding: 30,
    marginHorizontal: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  blockedIcon: {
    backgroundColor: '#FFEBEE',
    padding: 20,
    borderRadius: 50,
    marginBottom: 15,
  },
  blockedText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#D32F2F',
    textAlign: 'center',
    marginBottom: 8,
  },
  blockedSubtext: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    opacity: 0.8,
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
    color: 'rgba(255,255,255,0.7)',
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