import React, { useEffect, useState } from 'react';
import {
    View, Text, StyleSheet, SafeAreaView, ActivityIndicator
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from '../config/api';
import Toast from 'react-native-toast-message';
import { useNavigation } from '@react-navigation/native';

export default function QRScannerScreen() {
    const [permission, requestPermission] = useCameraPermissions();
    const [scanned, setScanned] = useState(false);
    const [student, setStudent] = useState(null);
    const [blocked, setBlocked] = useState(false);
    const [blockTime, setBlockTime] = useState(null); // remaining time
    const [scanError, setScanError] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const navigation = useNavigation();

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
        };

        requestPermission();
        loadStudent();
    }, []);

    const handleBarcodeScanned = async ({ data }) => {
        if (scanned || blocked) return;
      
        // Check block before entering try-catch
        const blockedUntil = await AsyncStorage.getItem('blockedUntil');
        if (blockedUntil && Date.now() < parseInt(blockedUntil)) {
          const mins = Math.ceil((parseInt(blockedUntil) - Date.now()) / 60000);
          setBlocked(true);
          setBlockTime(mins);
          Toast.show({ type: 'error', text1: `Wait ${mins} minute(s)` });
      
          // Automatically remove block after time passes
          setTimeout(() => {
            setBlocked(false);
            setBlockTime(null);
          }, parseInt(blockedUntil) - Date.now());
      
          return; // ⛔ prevent try-catch from executing
        }
      
        try {
          setScanned(true);
          const qr = JSON.parse(data); // { sessionId, division, date }
      
          if (!student) {
            Toast.show({ type: 'error', text1: 'Student not loaded' });
            return;
          }
      
          if (student.division !== qr.division) {
            Toast.show({ type: 'error', text1: 'Division mismatch' });
            setTimeout(() => setScanned(false), 10000); // block scan for 10s
            return;
          }
      
          // ✅ Send to backend
          await axios.post('/students/scan', {
            studentId: student._id,
            qrData: {
              sessionId: qr.sessionId,
              division: qr.division,
              date: qr.date,
            },
          });
      
          Toast.show({ type: 'success', text1: 'Attendance marked' });
      
          // ✅ Set 30-min block and logout
          const blockUntil = Date.now() + 30 * 60 * 1000;
          await AsyncStorage.setItem('blockedUntil', blockUntil.toString());
          await AsyncStorage.removeItem('token');
          await AsyncStorage.removeItem('studentId');
          navigation.replace('Auth');

          
        } catch (err) {
          Toast.show({ type: 'error', text1: 'Invalid or expired QR' });
          setErrorMessage('Invalid or expired QR code!');
          setScanError(true);
          setScanned(false);
      
          setTimeout(() => {
            setScanError(false);
            setErrorMessage('');
          }, 4000);
        }
      };
      

    if (!permission) {
        return <ActivityIndicator size="large" style={{ marginTop: 50 }} />;
    }

    if (!permission.granted) {
        return (
            <View style={styles.center}>
                <Text style={styles.text}>Camera access required</Text>
                <Text onPress={requestPermission} style={styles.grantText}>Grant Permission</Text>
            </View>
        );
    }

    return (
        <SafeAreaView style={styles.container}>
            <Text style={styles.text}>Scan QR to Mark Attendance</Text>

            {blocked ? (
                <View style={styles.blockedBox}>
                    <Text style={styles.blockedText}>⏳ You're blocked from scanning</Text>
                    {blockTime && <Text style={styles.blockedSubtext}>Please wait {blockTime} more minute(s)</Text>}
                </View>
            ) : (
                <View style={[styles.scannerBox, scanError && styles.errorBorder]}>
                    <CameraView
                        style={StyleSheet.absoluteFillObject}
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={handleBarcodeScanned}
                    />
                    {scanError && (
                        <View style={styles.warningBox}>
                            <Text style={styles.warningText}>{errorMessage}</Text>
                        </View>
                    )}
                </View>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' },
    text: { fontSize: 18, marginBottom: 12 },
    scannerBox: {
        width: 260,
        height: 260,
        borderColor: '#1e90ff',
        borderWidth: 3,
        borderRadius: 12,
        overflow: 'hidden',
    },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    grantText: { color: 'blue', marginTop: 10 },
    errorBorder: {
        borderColor: 'red',
        borderWidth: 4,
    },
    warningBox: {
        position: 'absolute',
        bottom: -60,
        backgroundColor: '#ffcccc',
        borderColor: 'red',
        borderWidth: 2,
        borderRadius: 8,
        padding: 10,
        alignSelf: 'center',
    },
    warningText: {
        color: 'red',
        fontSize: 16,
        fontWeight: 'bold',
        textAlign: 'center',
    },
    blockedBox: {
        padding: 20,
        borderRadius: 12,
        backgroundColor: '#fff0f0',
        borderColor: 'red',
        borderWidth: 2,
    },
    blockedText: {
        fontSize: 18,
        fontWeight: 'bold',
        color: 'red',
        textAlign: 'center',
    },
    blockedSubtext: {
        fontSize: 16,
        marginTop: 6,
        color: '#555',
        textAlign: 'center',
    },
});
