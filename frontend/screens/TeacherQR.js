import React, { useEffect, useState, useRef } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import AnimatedBubbles from '../components/AnimatedBubbles';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView,
  ActivityIndicator, ScrollView, Alert
} from 'react-native';
import Toast from 'react-native-toast-message';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from '../config/api';
import QRCode from 'react-native-qrcode-svg';
import { useNavigation } from '@react-navigation/native';
import { Platform, StatusBar } from 'react-native';
import TextTicker from 'react-native-text-ticker';
import * as Location from 'expo-location';
import { BackHandler } from 'react-native';


export default function TeacherQR() {
  const [division, setDivision] = useState('A');
  const [qrData, setQrData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showTable, setShowTable] = useState(true);
  const [attendanceList, setAttendanceList] = useState([]);
  const [total, setTotal] = useState({ present: 0, total: 0 });
  const [techername, setTechername] = useState('');

  const navigation = useNavigation();

  const [teacherLocation, setTeacherLocation] = useState(null);
  const [locationPermission, setLocationPermission] = useState(null);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [locationReady, setLocationReady] = useState(false);
  const [watchId, setWatchId] = useState(null);

  // Updated presenty state management with refs for proper cleanup
  const [presentyActive, setPresentyActive] = useState(false);
  const [presentyLoading, setPresentyLoading] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(null);
  
  // Use refs to track intervals and prevent multiple timers
  const timerIntervalRef = useRef(null);
  const statusCheckIntervalRef = useRef(null);


  
  
  
    useEffect(() => {
      const backAction = async() => {
        await AsyncStorage.removeItem('teacherToken');
        await AsyncStorage.removeItem('teacherInfo');
        await AsyncStorage.removeItem('teacherLocation');
        await AsyncStorage.removeItem('locationPermission');
        navigation.navigate('TeacherLogin'); // Go to specific page
        return true; // Prevent default back behavior
      };
    
      const backHandler = BackHandler.addEventListener(
        'hardwareBackPress',
        backAction
      );
    
      return () => backHandler.remove(); // Cleanup
    }, []);
    
  



  useEffect(() => {
    initializeLocation();
    loadTeacherInfo();
    
    // Set up status check interval
    statusCheckIntervalRef.current = setInterval(() => {
      checkPresentyStatus();
    }, 30000);

    return () => {
      // Cleanup on unmount
      if (watchId) {
        Location.watchPositionAsync.clearWatch?.(watchId);
      }
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
      if (statusCheckIntervalRef.current) {
        clearInterval(statusCheckIntervalRef.current);
      }
    };
  }, []);

  // Generate QR when location is ready or division changes
  useEffect(() => {
    if (locationReady && teacherLocation) {
      fetchQR();
      // Reset presenty status when division changes
      checkPresentyStatus();
    }
  }, [division, locationReady, teacherLocation]);

  // Clear timer when division changes
  useEffect(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    // Reset timer display when division changes
    if (!presentyActive) {
      setTimeRemaining(null);
    }
  }, [division]);

  const loadTeacherInfo = async () => {
    try {
      const info = await AsyncStorage.getItem('teacherInfo');
      if (info) {
        const teacher = JSON.parse(info);
        setTechername(teacher.name);
        // Check initial presenty status
        await checkPresentyStatus();
      }
    } catch (err) {
      console.error('Error loading teacher info:', err);
    }
  };

  const checkPresentyStatus = async () => {
    try {
      const info = await AsyncStorage.getItem('teacherInfo');
      if (!info) return;

      const teacher = JSON.parse(info);
      const res = await axios.get(`/teachers/presenty-status/${teacher.teacherId}`);
      
      const wasActive = presentyActive;
      const isNowActive = res.data.presentyActive;
      
      setPresentyActive(isNowActive);
      
      // If presenty was just disabled, clear the timer
      if (wasActive && !isNowActive) {
        clearTimer();
        setTimeRemaining(null);
        return;
      }
      
      // Calculate time remaining if active
      if (isNowActive && res.data.activatedAt) {
        const activatedTime = new Date(res.data.activatedAt).getTime();
        const currentTime = Date.now();
        const elapsed = currentTime - activatedTime;
        const remaining = Math.max(0, 600000 - elapsed); // 10 minutes - elapsed time
        
        if (remaining > 0) {
          setTimeRemaining(remaining);
          // Start countdown timer if not already running
          if (!timerIntervalRef.current) {
            startCountdownTimer(remaining);
          }
        } else {
          // Auto-deactivate on frontend if time expired
          setPresentyActive(false);
          setTimeRemaining(null);
          clearTimer();
        }
      } else if (!isNowActive) {
        setTimeRemaining(null);
        clearTimer();
      }
    } catch (err) {
      console.error('Error checking presenty status:', err);
    }
  };

  const clearTimer = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  };

  const startCountdownTimer = (initialTime) => {
    // Clear any existing timer first
    clearTimer();
    
    const startTime = Date.now();
    
    timerIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, initialTime - elapsed);
      
      setTimeRemaining(remaining);
      
      if (remaining <= 0) {
        setPresentyActive(false);
        setTimeRemaining(null);
        clearTimer();
        Toast.show({
          type: 'info',
          text1: 'Presenty Auto-Deactivated',
          text2: '10 minute session expired'
        });
      }
    }, 1000);
  };

  // Initialize location - check storage first, then get fresh location if needed
  const initializeLocation = async () => {
    try {
      // First, try to load saved location from AsyncStorage
      const savedLocation = await AsyncStorage.getItem('teacherLocation');
      const savedPermission = await AsyncStorage.getItem('locationPermission');
      
      if (savedLocation && savedPermission === 'granted') {
        const location = JSON.parse(savedLocation);
        
        // Check if saved location is recent (less than 1 hour old)
        const locationAge = Date.now() - (location.timestamp || 0);
        const oneHour = 60 * 60 * 1000; // 1 hour in milliseconds
        
        if (locationAge < oneHour) {
          // Use saved location
          setTeacherLocation(location);
          setLocationPermission('granted');
          setLocationReady(true);
          
          Toast.show({
            type: 'success',
            text1: 'Using saved location',
            text2: 'Location loaded from storage'
          });
          return;
        }
      }

      // If no saved location or it's too old, get fresh location
      await setupLocation();
      
    } catch (error) {
      console.error('Error initializing location:', error);
      await setupLocation(); // Fallback to fresh location
    }
  };

  const setupLocation = async () => {
    try {
      setLoadingLocation(true);
      
      Toast.show({
        type: 'info',
        text1: 'Loading location...',
        text2: 'Please wait while we get your location'
      });

      const { status } = await Location.requestForegroundPermissionsAsync();
      setLocationPermission(status === 'granted');

      if (status === 'granted') {
        await getCurrentLocation();
        startLocationWatching();
        
        // Save permission status
        await AsyncStorage.setItem('locationPermission', status);
      } else {
        setLoadingLocation(false);
        Alert.alert(
          'Location Permission Required',
          'Location access is needed to generate QR codes with location verification for secure attendance marking.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Grant Permission', onPress: () => setupLocation() }
          ]
        );
      }
    } catch (error) {
      console.error('Location setup error:', error);
      setLoadingLocation(false);
      Toast.show({
        type: 'error',
        text1: 'Location setup failed',
        text2: 'Please try again or check app permissions'
      });
    }
  };

  const getCurrentLocation = async () => {
    try {
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        timeout: 15000, // Increased timeout
      });
      
      // Add timestamp to location data
      const locationWithTimestamp = {
        ...location,
        timestamp: Date.now()
      };
      
      setTeacherLocation(locationWithTimestamp);
      setLocationReady(true);
      
      // Save location to AsyncStorage
      await AsyncStorage.setItem('teacherLocation', JSON.stringify(locationWithTimestamp));
      
      Toast.show({
        type: 'success',
        text1: 'Location acquired',
        text2: `Accuracy: ${Math.round(location.coords.accuracy)}m`
      });
    } catch (error) {
      console.error('Error getting location:', error);
      Toast.show({
        type: 'error',
        text1: 'Failed to get location',
        text2: 'Please ensure GPS is enabled and try again'
      });
      
      // Retry after 3 seconds
      setTimeout(() => {
        getCurrentLocation();
      }, 3000);
    } finally {
      setLoadingLocation(false);
    }
  };

  const startLocationWatching = async () => {
    try {
      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 30000,
          distanceInterval: 10,
        },
        async (location) => {
          const locationWithTimestamp = {
            ...location,
            timestamp: Date.now()
          };
          
          setTeacherLocation(locationWithTimestamp);
          
          // Update saved location
          await AsyncStorage.setItem('teacherLocation', JSON.stringify(locationWithTimestamp));
          
          if (!locationReady) {
            setLocationReady(true);
          }
        }
      );
      setWatchId(subscription);
    } catch (error) {
      console.error('Error watching location:', error);
    }
  };
  
  const fetchQR = async () => {
    // Don't proceed if location is not ready
    if (!locationReady || !teacherLocation?.coords) {
      console.log('Location not ready for QR generation');
      return;
    }

    try {
      setLoading(true);
  
      const info = await AsyncStorage.getItem("teacherInfo");
      if (!info) throw new Error("No teacher info found in AsyncStorage");
  
      let teacher;
      try {
        teacher = JSON.parse(info);
      } catch (parseErr) {
        throw new Error("Failed to parse teacher info: " + parseErr.message);
      }
  
      const payload = {
        teacherId: teacher.teacherId,
        year: teacher.year,
        subject: teacher.subject,
        division,
        teacherLocation: {
          latitude: teacherLocation.coords.latitude,
          longitude: teacherLocation.coords.longitude,
          accuracy: teacherLocation.coords.accuracy,
          timestamp: Date.now(),
        },
      };
  
      const res = await axios.post("/teachers/generate-qr", payload);
  
      if (!res?.data?.qrData) throw new Error("Invalid response from server: QR data missing");
  
      setQrData(res.data.qrData);
  
    } catch (err) {
      // console.error("❌ QR Generation Error:", err.message || err);
      Toast.show({
        type: "error",
        text1: "QR generation failed",
        text2: err.message || "Unexpected error occurred"
      });
    } finally {
      setLoading(false);
    }
  };

  const togglePresenty = async () => {
    try {
      setPresentyLoading(true);
      const info = await AsyncStorage.getItem('teacherInfo');
      const teacher = JSON.parse(info);

      const res = await axios.post('/teachers/toggle-presenty', {
        teacherId: teacher.teacherId,
        active: !presentyActive,
      });

      setPresentyActive(res.data.presentyActive);
      
      // Clear any existing timer first
      clearTimer();
      
      // Set timer for 10 minutes if activated
      if (res.data.presentyActive) {
        const tenMinutes = 600000; // 10 minutes
        setTimeRemaining(tenMinutes);
        startCountdownTimer(tenMinutes);
      } else {
        // Clear timer when deactivated
        setTimeRemaining(null);
      }

      Toast.show({ type: 'success', text1: res.data.message });
    } catch (err) {
      console.error('Toggle presenty error:', err);
      Toast.show({ type: 'error', text1: 'Failed to toggle presenty' });
    } finally {
      setPresentyLoading(false);
    }
  };

  const handleLogout = async () => {
    // Clear all timers before logout
    clearTimer();
    if (statusCheckIntervalRef.current) {
      clearInterval(statusCheckIntervalRef.current);
    }
    
    // Clear all stored data including location
    await AsyncStorage.removeItem('teacherToken');
    await AsyncStorage.removeItem('teacherInfo');
    await AsyncStorage.removeItem('teacherLocation');
    await AsyncStorage.removeItem('locationPermission');
    
    Toast.show({ type: 'success', text1: 'Logged out successfully' });
    navigation.replace('Auth');
  };

  const formatTimeRemaining = (milliseconds) => {
    const minutes = Math.floor(milliseconds / 60000);
    const seconds = Math.floor((milliseconds % 60000) / 1000);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const retryLocation = () => {
    setLocationReady(false);
    setupLocation();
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
            {techername.toUpperCase() || 'QR'} - {qrData?.subject.toUpperCase() || '' || 'Subject'} - {qrData?.year}
          </TextTicker>

          <TouchableOpacity style={styles.logOutBtn} onPress={handleLogout}>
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

        {/* QR Display */}
        <View style={{ marginTop: 40, alignItems: 'center' }}>
          {loadingLocation ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#fff" />
              <Text style={styles.loadingText}>Loading location...</Text>
              <Text style={styles.subLoadingText}>Please ensure GPS is enabled</Text>
            </View>
          ) : !locationReady ? (
            <View style={styles.loadingContainer}>
              <Text style={styles.errorText}>Location not available</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={retryLocation}>
                <Text style={styles.retryBtnText}>Retry Location</Text>
              </TouchableOpacity>
            </View>
          ) : loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#fff" />
              <Text style={styles.loadingText}>Generating QR Code...</Text>
            </View>
          ) : qrData ? (
            <>
              <QRCode
                value={JSON.stringify({
                  sessionId: qrData._id,
                  division: qrData.division,
                  date: qrData.date,
                  year: qrData.year
                })}
                size={250}
              />
              <Text style={styles.qrLabel}>
                QR for {qrData.subject} - Div {qrData.division}
              </Text>
              {/* Location status indicator */}
              <View style={styles.locationStatus}>
                <Text style={styles.locationStatusText}>
                  📍 Location: {locationReady ? 'Ready' : 'Loading...'}
                </Text>
                {teacherLocation && (
                  <Text style={styles.locationAccuracy}>
                    Accuracy: ~{Math.round(teacherLocation.coords?.accuracy || 0)}m
                  </Text>
                )}
              </View>
              
              <View style={styles.PresntyDiv}>
                <TouchableOpacity
                  style={[
                    styles.presentyBtn,
                    presentyActive ? styles.presentyActive : styles.presentyInactive,
                  ]}
                  onPress={togglePresenty}
                  disabled={presentyLoading}
                >
                  {presentyLoading ? (
                    <ActivityIndicator color="white" />
                  ) : (
                    <Text style={styles.presentyText}>
                      {presentyActive ? "Disable Presenty" : "Set Presenty Active"}
                    </Text>
                  )}
                </TouchableOpacity>

                {/* Timer Display */}
                {presentyActive && timeRemaining && (
                  <View style={styles.timerContainer}>
                    <Text style={styles.timerText}>
                      Time remaining: {formatTimeRemaining(timeRemaining)}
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
          ) : (
            <View style={styles.loadingContainer}>
              <Text style={styles.errorText}>Failed to generate QR</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={fetchQR}>
                <Text style={styles.retryBtnText}>Retry QR Generation</Text>
              </TouchableOpacity>
            </View>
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