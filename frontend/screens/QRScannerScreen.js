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
  const [distance, setDistance] = useState(null);
  const [withinRange, setWithinRange] = useState(false);
  const [watchId, setWatchId] = useState(null);
  const [isTakingPhoto, setIsTakingPhoto] = useState(false);
  const [hasFaceRegistered, setHasFaceRegistered] = useState(false);
  const [checkingFaceStatus, setCheckingFaceStatus] = useState(false);
  const [cameraKey, setCameraKey] = useState(0); // For forcing camera restart
  const [cameraReady, setCameraReady] = useState(false);
  const cameraRef = useRef(null);
  const navigation = useNavigation();
  const { division, department, sessionId, teacherName,subject } = route.params;
  // console.log('QRScannerScreen params:', division, department, sessionId, teacherName);
  // Constants for location verification



  const MAX_DISTANCE_METERS = 100;
  const [teacherLat, setTeacherLat] = useState(18.4965300);
  const [teacherLng, setTeacherLng] = useState(73.9257319);
  // const validateSession = async (sessionId) => {
  //   try {
  //     const validationRes = await axios.get(`/teachers/validate-session-again/${sessionId}`);

  //     console.log('Session validation response:', validationRes.data);
  //     if(!validationRes.data.presentyActive) {
  //       Toast.show({ type: 'error', text1: 'Presenty not active by teacher' });
  //       return false;
  //     }
  //   } catch (error) {
  //     console.error('Error validating session:', error);
  //   }
  // };
  // validateSession()


  useEffect(() => {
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
    checkBlocked();
  }, []);




  useEffect(() => {
    const loadStudent = async () => {
      const id = await AsyncStorage.getItem('studentId');
      if (!id) return;
      const res = await axios.get(`/students/${id}`);
      setStudent(res.data);
      // Check if student has face registered
      // console.log('fetched student:', res.data);
      await checkFaceRegistrationStatus(id);
    };
    const validateSession = async (sessionId) => {
      try {
        const validationRes = await axios.get(`/teachers/validate-session-again/${sessionId}`);

        console.log('Session validation response:', validationRes.data);
        if (!validationRes.data.presentyActive) {
          Toast.show({ type: 'error', text1: 'Presenty not active by teacher' });
          navigation.replace('SelectClass');
          return false;
        }
      } catch (error) {
        console.error('Error validating session:', error);
      }
    };
    const setupPermissions = async () => {
      await requestPermission();

      const { status } = await Location.requestForegroundPermissionsAsync();
      setLocationPermission(status === 'granted');

      if (status === 'granted') {
        await getCurrentLocation();
        startLocationWatching();
      } else {
        setLoadingLocation(false);
        Toast.show({
          type: 'error',
          text1: 'Location permission required for attendance marking'
        });
      }
    };

    loadStudent();
    setupPermissions();
    validateSession(sessionId);

    // Delay camera initialization to fix blank screen
    const timer = setTimeout(() => {
      setCameraReady(true);
    }, 500);

    return () => {
      if (watchId) {
        Location.watchPositionAsync.clearWatch?.(watchId);
      }
      clearTimeout(timer);
    };
  }, []);

  const checkFaceRegistrationStatus = async (studentId) => {
    try {
      setCheckingFaceStatus(true);
      const response = await axiosPy.get(`/face/check-registration/${studentId}`);
      setHasFaceRegistered(response.data.hasRegistration);
    } catch (error) {
      console.log('Error checking face registration:', error);
      Toast.show({
        type: 'error',
        text1: 'Error checking face registration',
        text2: 'Please try again later'
      });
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
      updateDistance(currentLocation);
      // console.log('Current location:', currentLocation.coords);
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

  const startLocationWatching = async () => {
    try {
      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 2000,
          distanceInterval: 1,
        },
        (location) => {
          setLocation(location);
          updateDistance(location);
        }
      );
      setWatchId(subscription);
    } catch (error) {
      console.log('Error watching location:', error);
      Toast.show({
        type: 'error',
        text1: 'Failed to start location watching'
      });
    }
  };

  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) *
      Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // Distance in meters
  };

  const updateDistance = (currentLocation, teacherLocation) => {
    if (currentLocation) {
      const dist = calculateDistance(
        currentLocation.coords.latitude,
        currentLocation.coords.longitude,
        teacherLat,
        teacherLng
      );
      setDistance(Math.round(dist));
      setWithinRange(dist <= MAX_DISTANCE_METERS);
    }
  };

  const verifyLocationProximity = async (teacherLat, teacherLng) => {
    if (!location) {
      await getCurrentLocation();
      if (!location) {
        throw new Error('Unable to get current location');
      }
    }

    const distance = calculateDistance(
      location.coords.latitude,
      location.coords.longitude,
      teacherLat,
      teacherLng
    );

    if (distance > MAX_DISTANCE_METERS) {
      throw new Error(`You are ${Math.round(distance)}m away from teacher. Please move closer (within ${MAX_DISTANCE_METERS}m)`);
    }

    return true;
  };

  // FIXED: Restart camera function
  const restartCamera = () => {
    // Force camera restart by changing key
    setCameraKey(prev => prev + 1);
    setCameraReady(false);

    setTimeout(() => {
      setCameraReady(true);
    }, 100);
  };

  const toggleCameraFacing = () => {
    const newFacing = facing === 'back' ? 'front' : 'back';
    setFacing(newFacing);

    // Force camera restart on toggle to fix initialization
    restartCamera();
  };

  const takeFacePhoto = async () => {
    if (!cameraRef.current || isTakingPhoto || blocked || !cameraReady) return;

    // Check if student has face registered
    if (!hasFaceRegistered) {
      Toast.show({
        type: 'error',
        text1: 'Face Not Registered',
        text2: 'Please register your face first in Face Registration'
      });
      return;
    }

    if (!withinRange) {
      Toast.show({
        type: 'error',
        text1: `Move ${distance - MAX_DISTANCE_METERS}m closer to teacher`,
        text2: 'Location verification required'
      });
      return;
    }

    try {
      setIsTakingPhoto(true);

      // Capture photo with higher quality for better verification
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.9, // Increased quality for better verification
        base64: true,
        skipProcessing: false,
      });

      // Verify face with backend - SECURE VERSION
      await verifyFaceForAttendance(photo.base64);

    } catch (error) {
      console.log('Error taking face photo:', error);
      Toast.show({
        type: 'error',
        text1: 'Camera Error',
        text2: 'Failed to capture image'
      });
      restartCamera(); // Restart camera on error
    } finally {
      setIsTakingPhoto(false);
    }
  };
  const validateSessionWithLocation = async (sessionId, studentLocation) => {
    try {
      const validationRes = await axios.get(`/teachers/validate-session/${sessionId}`, {
        params: {
          studentLat: studentLocation?.latitude,
          studentLng: studentLocation?.longitude
        }
      });
      // console.log('Session validation response:', validationRes.data);
      return validationRes.data;
    } catch (error) {
      throw error;
    }
  };

  const verifyFaceForAttendance = async (base64Image) => {
    try {
      const studentId = await AsyncStorage.getItem('studentId');
      const deviceId = await AsyncStorage.getItem('deviceId');

      if (!studentId) {
        Toast.show({
          type: 'error',
          text1: 'Authentication Error',
          text2: 'Student ID not found. Please login again.'
        });
        return;
      }

      // Check if location is still loading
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

      Toast.show({
        type: 'info',
        text1: 'Verifying Face...',
        text2: 'Please wait while we verify your identity'
      });

      // Validate session with server-side distance verification
      let validationData;
      try {
        validationData = await validateSessionWithLocation(sessionId, location.coords);

        if (!validationData.presentyActive) {
          Toast.show({ type: 'error', text1: 'Presenty not active by teacher' });
          return;
        }

        // Server-side distance verification
        if (validationData.serverSideDistance !== null && !validationData.withinServerRange) {
          Toast.show({
            type: 'error',
            text1: 'Distance Verification Failed',
            text2: `You are ${validationData.serverSideDistance}m away. Move within ${validationData.maxAllowedDistance}m`
          });
          return;
        }

      } catch (err) {
        Toast.show({ type: 'error', text1: 'Failed to validate session' });
        return;
      }

      // Update local distance display with server data if available
      if (validationData.serverSideDistance !== null) {
        setDistance(validationData.serverSideDistance);
        setWithinRange(validationData.withinServerRange);
      }

      // Continue with face verification...
      const response = await axiosPy.post('/face/verify-attendance', {
        imageData: base64Image,
        studentId: studentId,
        studentLocation: {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          timestamp: Date.now()
        }
      });

      // Rest of your existing face verification logic...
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

        await axios.post('/students/face-attendance', {
          studentId: studentId,
          deviceId: deviceId,
          sessionData: {
            sessionId: sessionId,
            division: division,
            year: student.year,
          },
          studentLocation: {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            timestamp: Date.now()
          }
        });

        Toast.show({
          type: 'success',
          text1: 'Attendance Marked Successfully!',
          text2: `Verified: ${response.data.student.name}`,
          visibilityTime: 4000
        });

        const blockUntil = Date.now() + 30 * 60 * 1000;
        await AsyncStorage.setItem('blockedUntil', blockUntil.toString());

        await AsyncStorage.removeItem('token');
        await AsyncStorage.removeItem('studentId');

        setTimeout(() => {
          navigation.replace('Auth');
        }, 2000);

      } else {
        // Your existing error handling...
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
            { text: 'Try Again', onPress: () => restartCamera() },
            { text: 'Register Face', onPress: () => navigation.navigate('Face') }
          ]
        );
      }
    } catch (error) {
      console.log('Face verification error:', error);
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
      } catch (err) {
        Toast.show({ type: 'error', text1: 'QR data corrupted' });
        setScanned(false);
        return;
      }

      if (!student) {
        Toast.show({ type: 'error', text1: 'Student not loaded' });
        setScanned(false);
        return;
      }

      if (!locationPermission) {
        Toast.show({
          type: 'error',
          text1: 'Location permission required'
        });
        setScanned(false);
        return;
      }

      if (student.year !== qr.year) {
        Toast.show({ type: 'error', text1: 'Year mismatch' });
        setTimeout(() => setScanned(false), 3000);
        return;
      }

      if (student.division !== qr.division) {
        Toast.show({ type: 'error', text1: 'Division mismatch' });
        setTimeout(() => setScanned(false), 3000);
        return;
      }

      let validationData;
      try {
        const validationRes = await axios.get(`/teachers/validate-session/${qr.sessionId}`);
        validationData = validationRes.data;

        if (!validationData.presentyActive) {
          Toast.show({ type: 'error', text1: 'Presenty not active by teacher' });
          setScanned(false);
          return;
        }
      } catch (err) {
        Toast.show({ type: 'error', text1: 'Failed to validate session this wala 2' });
        setScanned(false);
        return;
      }

      try {
        if (validationData.teacherLocation) {
          await verifyLocationProximity(
            validationData.teacherLocation.latitude,
            validationData.teacherLocation.longitude
          );
        } else {
          Toast.show({
            type: 'error',
            text1: 'Teacher location not available'
          });
          setScanned(false);
          return;
        }
      } catch (locationError) {
        Toast.show({
          type: 'error',
          text1: locationError.message
        });
        setScanned(false);
        return;
      }

      const blockedUntil = await AsyncStorage.getItem('blockedUntil');
      if (blockedUntil && Date.now() < parseInt(blockedUntil)) {
        const mins = Math.ceil((parseInt(blockedUntil) - Date.now()) / 60000);
        setBlocked(true);
        setBlockTime(mins);
        Toast.show({ type: 'error', text1: `Wait ${mins} min(s) before next scan` });

        setTimeout(() => {
          setBlocked(false);
          setBlockTime(null);
        }, parseInt(blockedUntil) - Date.now());

        return;
      }
      // console.log('reponsefromdata----------')

      const res = await axios.post('/students/scan', {
        studentId: student._id,
        qrData: {
          sessionId: qr.sessionId,
          division: qr.division,
          date: qr.date,
          year: qr.year,
        },
        studentLocation: {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          timestamp: Date.now()
        },
        deviceId: await AsyncStorage.getItem('deviceId')
      });

      Toast.show({ type: 'success', text1: 'Attendance marked' });

      const blockUntil = Date.now() + 30 * 60 * 1000;
      await AsyncStorage.setItem('blockedUntil', blockUntil.toString());

      await AsyncStorage.removeItem('token');
      await AsyncStorage.removeItem('studentId');
      navigation.replace('Auth');

    } catch (err) {
      console.log('Scan error:', err);
      Toast.show({ type: 'error', text1: 'Invalid or expired QR' });
      setScanned(false);
    }
  };

  if (!permission) {
    return <ActivityIndicator size="large" style={{ marginTop: 50 }} />;
  }

  if (!permission.granted) {
    return (
      <LinearGradient colors={['#50a3a2', '#53e3a6']} style={styles.container}>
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
      <LinearGradient colors={['#50a3a2', '#53e3a6']} style={styles.container}>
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

  return (
    <LinearGradient
      colors={['#667eea', '#764ba2']}
      style={styles.container}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      <AnimatedBubbles />
      <SafeAreaView style={styles.safeArea}>
        {/* Professional Header */}
        <View style={styles.header}>
          <View style={styles.navigationButtons}>
            <TouchableOpacity
              onPress={() => navigation.navigate('Auth')}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={18} color="white" />
              <Text style={styles.backButtonText}>Auth</Text>
            </TouchableOpacity>

            <View style={styles.brandContainer}>
              <Text style={styles.brandTitle}>ATTENDIFY</Text>
              <Text style={styles.brandSubtitle}>PROFESSIONAL</Text>
            </View>
            {!hasFaceRegistered && (
              <>
                <TouchableOpacity
                  onPress={() => navigation.navigate('Face')}
                  style={styles.backButton}
                >
                  <Ionicons name="person-add" size={18} color="white" />
                  <Text style={styles.backButtonText}>Register</Text>

                </TouchableOpacity>
              </>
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

            {/* Status Indicator */}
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
                  {hasFaceRegistered ? 'Verified User' : 'Registration Required'}
                </Text>
              </View>
            )}
          </View>
           
        </View>
 <View style={styles.title}>
              <Text style={styles.title}>Attendence For: {subject || 'Nul'}</Text>
              </View>
        {/* Main Content */}
        <View style={styles.mainContent}>
          {/* Distance Monitor */}
          {location && distance !== null && (
            <View style={styles.distanceMonitor}>
              <View style={styles.metricHeader}>
                <Ionicons name="location" size={18} color="#4CAF50" />
                <Text style={styles.metricTitle}>Proximity Status</Text>
              </View>
              <View style={styles.distanceDisplay}>
                <Text style={styles.distanceValue}>{distance}m</Text>
                <Text style={styles.distanceLabel}>from instructor</Text>
              </View>
              <View style={[
                styles.rangeStatus,
                withinRange ? styles.withinRange : styles.outOfRange
              ]}>
                <Ionicons
                  name={withinRange ? "checkmark-circle" : "warning"}
                  size={14}
                  color="white"
                />
                <Text style={styles.rangeStatusText}>
                  {withinRange ? "AUTHORIZED RANGE" : `MOVE ${distance - MAX_DISTANCE_METERS}M CLOSER`}
                </Text>
              </View>
            </View>
          )}

          {/* Location Status */}
          {loadingLocation ? (
            <View style={styles.locationStatus}>
              <ActivityIndicator size="small" color="white" />
              <Text style={styles.locationText}>Acquiring location...</Text>
            </View>
          ) : location ? (
            <View style={styles.locationStatus}>
              <Ionicons name="checkmark-circle" size={14} color="#4CAF50" />
              <Text style={styles.locationText}>Location verified</Text>
            </View>
          ) : null}

          {/* Camera Section */}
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
                        (!withinRange || isTakingPhoto || !hasFaceRegistered || !cameraReady || loadingLocation) && styles.captureButtonDisabled
                      ]}
                      onPress={takeFacePhoto}
                      disabled={!withinRange || isTakingPhoto || !hasFaceRegistered || !cameraReady || loadingLocation}
                    >
                      {isTakingPhoto ? (
                        <ActivityIndicator size="large" color="white" />
                      ) : loadingLocation ? (
                        <>
                          <ActivityIndicator size="small" color="white" />
                          <Text style={styles.captureButtonText}>Getting Location...</Text>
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
                      {/* <Text style={styles.guideText}>Center your face in frame</Text> */}
                    </View>
                  )}
                </View>
              </View>
            </View>
          )}
        </View>

        {/* Bottom Section */}
        <View style={styles.bottomSection}>
          {/* {student && (
            <View style={styles.studentInfo}>
              <View style={styles.studentAvatar}>
                <Text style={styles.avatarText}>
                  {student.name.split(' ').map(n => n[0]).join('')}
                </Text>
              </View>
              <View style={styles.studentDetails}>
                <Text style={styles.studentName}>{student.name}</Text>
                <Text style={styles.studentMeta}>
                  {student.rollNo} • Year {student.year} • Div {student.division}
                </Text>
              </View>
              <View style={styles.verificationBadge}>
                <Ionicons name="checkmark-circle" size={18} color="#4CAF50" />
              </View>
            </View>
          )} */}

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
    paddingTop: 40, // Proper safe area padding to avoid header overlap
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
    // Removed all shadow properties that were causing weird shadows
  },

  backButtonText: {
    color: 'white',
    fontSize: 13,
    fontWeight: '600',
  },

  // NEW BRAND STYLES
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

  title: {
    fontSize: 17,
    fontWeight: '600',
    color: 'white',
    textAlign: 'center',
  },

  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    gap: 6,
    // Removed shadow properties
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
    justifyContent: 'flex-start', // Proper alignment
  },

  // FIXED DISTANCE MONITOR
  distanceMonitor: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 15,
    width: '100%',
    alignItems: 'center',
    // Clean shadow
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },

  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },

  metricTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },

  distanceDisplay: {
    alignItems: 'center',
    marginBottom: 8,
  },

  distanceValue: {
    fontSize: 32,
    fontWeight: '700',
    color: '#667eea',
    marginBottom: 2,
  },

  distanceLabel: {
    fontSize: 13,
    color: '#666',
    marginBottom: 10,
  },

  rangeStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 4,
  },

  withinRange: {
    backgroundColor: '#4CAF50',
  },

  outOfRange: {
    backgroundColor: '#FF5252',
  },

  rangeStatusText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 10,
    textTransform: 'uppercase',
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
    width: screenWidth * 0.9, // Slightly wider for better proportion
    height: screenHeight * 0.4, // Reduced height to prevent overflow
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#000',
    // Clean shadow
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
    bottom: 20,
    alignSelf: 'center',
    backgroundColor: 'rgba(102, 126, 234, 0.9)',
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

  // FIXED GUIDE STYLES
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

  // FIXED BLOCKED CONTAINER
  blockedContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    padding: 30,
    marginHorizontal: 10,
    // Clean shadow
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
    paddingBottom: 30, // More bottom padding for better spacing
    paddingTop: 10,
    alignItems: 'center',
  },

  // FIXED STUDENT INFO
  studentInfo: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    alignItems: 'center',
    width: '100%',
    // Clean shadow
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },

  studentAvatar: {
    backgroundColor: '#667eea',
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 15,
  },

  avatarText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },

  studentDetails: {
    flex: 1,
  },

  studentName: {
    color: '#333',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },

  studentMeta: {
    color: '#666',
    fontSize: 12,
    fontWeight: '500',
  },

  verificationBadge: {
    marginLeft: 10,
  },

  modeIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    // Clean shadow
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

  // PERMISSION SCREENS
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 30,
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

// REPLACE THE MAIN RETURN JSX WITH THIS:


// REPLACE/ADD THESE STYLES (keeping existing ones and modifying these):

