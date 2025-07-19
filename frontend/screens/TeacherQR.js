import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView,
  ActivityIndicator, ScrollView
} from 'react-native';
import Toast from 'react-native-toast-message';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from '../config/api';
import QRCode from 'react-native-qrcode-svg';
import { useNavigation } from '@react-navigation/native';
import { Platform, StatusBar } from 'react-native';
import TextTicker from 'react-native-text-ticker';


export default function TeacherQR() {
  const [division, setDivision] = useState('A');
  const [qrData, setQrData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showTable, setShowTable] = useState(true);
  const [attendanceList, setAttendanceList] = useState([]);
  const [total, setTotal] = useState({ present: 0, total: 0 });

  const navigation = useNavigation();

  const fetchQR = async () => {
    try {
      setLoading(true);
      const info = await AsyncStorage.getItem('teacherInfo');
      const teacher = JSON.parse(info);
      const res = await axios.post('/teachers/generate-qr', {
        teacherId: teacher.teacherId,
        year: teacher.year || 'Test',
        subject: teacher.subject,
        division,
      });
      setQrData(res.data.qrData);
      // console.log('QR Data:', res.data.qrData);
    } catch (err) {
      Toast.show({ type: 'error', text1: 'QR generation failed' });
    } finally {
      setLoading(false);
    }
  };
  const fetchAttendance = async () => {
    if (!qrData?._id) return;

    try {
      const res = await axios.get(`/teachers/monitor/${qrData._id}`);
      const { students = [], present = 0, total = 0 } = res.data;

      // Create formatted list with P/A status
      const combined = students.map(s => ({
        name: s.name,
        rollNo: s.rollNo,
        status: s.present ? 'P' : 'A',
      }));

      setAttendanceList(combined);
      setTotal({ present, total });
      setShowTable(true);
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Failed to load attendance' });
    }
  };
  const [presentyActive, setPresentyActive] = useState(false);

  const togglePresenty = async () => {
    try {
      const info = await AsyncStorage.getItem('teacherInfo');
      const teacher = JSON.parse(info);
      const res = await axios.post('/teachers/toggle-presenty', {
        teacherId: teacher.teacherId,
        active: !presentyActive,
      });

      setPresentyActive(!presentyActive);
      Toast.show({ type: 'success', text1: res.data.message });
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Failed to toggle presenty' });
    }
  };

  useEffect(() => {
    fetchQR();
  }, [division]);

  const handleLogout = async () => {
    await AsyncStorage.removeItem('teacherToken');
    await AsyncStorage.removeItem('teacherInfo');
    navigation.replace('Auth');
  };
  const teacher = 'Asif'
  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TextTicker
          style={styles.tickerText}
          duration={6000}
          loop
          bounce
          repeatSpacer={50}
          marqueeDelay={1000}
        >
          {teacher}
        </TextTicker>

        <TouchableOpacity onPress={handleLogout}>
          <Text style={styles.logout}>Logout</Text>
        </TouchableOpacity>
      </View>



      {/* Division Selector */}
      <View style={styles.divSelect}>
        {['A', 'B'].map(div => (
          <TouchableOpacity
            key={div}
            style={[styles.divBtn, division === div && styles.active]}
            onPress={() => setDivision(div)}>
            <Text style={{ color: division === div ? '#fff' : '#1e293b', fontWeight: '600' }}>
              Div {div}
            </Text>

          </TouchableOpacity>
        ))}
      </View>



      {/* QR Display */}
      <View style={{ marginTop: 40, alignItems: 'center' }}>
        {loading ? (
          <ActivityIndicator size="large" color="#0000ff" />
        ) : qrData ? (
          <>
            <QRCode
              value={JSON.stringify({
                sessionId: qrData._id, //Session Id  
                division: qrData.division,
                date: qrData.date,
                year: qrData.year

              })}
              size={250}
            />
            <Text style={styles.qrLabel}>
              QR for {qrData.subject} - Div {qrData.division}
            </Text>
            <View style={styles.PresntyDiv}>
              <TouchableOpacity
                style={[
                  styles.presentyBtn,
                  presentyActive ? styles.presentyActive : styles.presentyInactive,
                ]}
                onPress={togglePresenty}
              >
                <Text style={styles.presentyText}>
                  {presentyActive ? "Disable Presenty" : "Set Presenty Active"}
                </Text>
              </TouchableOpacity>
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
          <Text>No QR Data</Text>
        )}
      </View>

      {/* Attendance Table */}


    </SafeAreaView >
  );

}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight + 10 : 20,
    paddingHorizontal: 20,
    backgroundColor: '#f5f7fa', // light gray background
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between', // for spacing between name and logout
    alignItems: 'center',
    marginBottom: 10,
    borderBottomWidth: 1,
    borderColor: '#dce3ea',
    paddingHorizontal: 10,
  },
  tickerText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    maxWidth: 200, // Adjust based on screen space
  },
  

  heading: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1e293b', // slate-800
  },

  logout: {
    fontSize: 14,
    color: '#fff',
    backgroundColor: '#ef4444', // red-500
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    fontWeight: '600',
    elevation: 3,

  },

  presentyBtn: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',

    elevation: 3,
  },

  presentyActive: {
    backgroundColor: '#ef4444', // red-500
  },

  presentyInactive: {
    backgroundColor: '#22c55e', // green-500
  },

  presentyText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  PresntyDiv: {
    flex: 'column',
    gap: 10,
    marginTop: 20
  },
  divSelect: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 25,
  },

  divBtn: {
    borderWidth: 1,
    borderColor: '#cbd5e1', // gray-300
    backgroundColor: '#fff',
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginHorizontal: 8,
    borderRadius: 10,
    elevation: 1,
  },

  active: {
    backgroundColor: '#3b82f6', // blue-500
    borderColor: '#3b82f6',
  },


  qrLabel: {
    marginTop: 15,
    fontSize: 16,
    color: '#1f2937', // gray-800
    fontWeight: '500',
  },

  monitorBtn: {

    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: '#007bff',
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  monitorBtnText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },

  tableContainer: {
    marginTop: 30,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    padding: 12,
    backgroundColor: '#ffffff',
  },

  tableTitle: {
    fontWeight: '700',
    fontSize: 16,
    marginBottom: 10,
    textAlign: 'center',
    color: '#0f172a',
  },

  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 5,
    borderBottomWidth: 1,
    borderColor: '#e2e8f0',
  },

  headerRow: {
    backgroundColor: '#f1f5f9',
    borderBottomWidth: 2,
    borderColor: '#3b82f6',
  },

  cell: {
    flex: 1,
    textAlign: 'center',
    color: '#334155',
  },

  printBtn: {
    marginTop: 10,
    paddingVertical: 12,
    backgroundColor: '#1e40af', // blue-800
    borderRadius: 10,
  },

  printBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    textAlign: 'center',
  },
});



