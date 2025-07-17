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
                subject: teacher.subject,
                division,
            });
            setQrData(res.data.qrData);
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


    useEffect(() => {
        fetchQR();
    }, [division]);

    const handleLogout = async () => {
        await AsyncStorage.removeItem('teacherToken');
        await AsyncStorage.removeItem('teacherInfo');
        navigation.replace('Auth');
    };

    return (
        <SafeAreaView style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <Text style={styles.heading}>QR Generator</Text>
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
                        <Text>Div {div}</Text>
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
                                sessionId: qrData._id,
                                division: qrData.division,
                                date: qrData.date,
                            })}
                            size={250}
                        />
                        <Text style={styles.qrLabel}>
                            QR for {qrData.subject} - Div {qrData.division}
                        </Text>
                        <TouchableOpacity  onPress={() => navigation.navigate('AttendanceList')}>
                            <Text style={styles.monitorBtn}>Monitor Attendance</Text>
                        </TouchableOpacity>
                    </>
                ) : (
                    <Text>No QR Data</Text>
                )}
            </View>

            {/* Attendance Table */}
           

        </SafeAreaView>
    );

}



import {  Platform, StatusBar } from 'react-native';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight + 10 : 20,
    paddingHorizontal: 20,
    backgroundColor: '#fff',
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    
    paddingVertical: 15,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderColor: '#ccc',
  },

  heading: {
    fontSize: 22,
    fontWeight: 'bold',
  
  },

  logout: {
    fontSize: 16,
    color: '#fff',
    backgroundColor: 'red',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 6,
    overflow: 'hidden',
    fontWeight: 'bold',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3, // for Android
  },
  qrLabel:{
    padding:10
  },
  divSelect: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 30,
  },

  divBtn: {
    borderWidth: 1,
    borderColor: '#aaa',
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginHorizontal: 10,
    borderRadius: 8,
  },

  active: {
    backgroundColor: '#d0eaff',
    borderColor: '#1e90ff',
  },

  monitorBtn: {
    marginTop: 20,
    padding: 10,
    borderRadius: 8,
    borderColor:'black',
    backgroundColor: '#e0f7ff',
    alignItems: 'center', // center text
  },
  
  monitorText: {
    color: '#0077cc',
    fontWeight: 'bold',
    textAlign: 'center',
  },

  tableContainer: {
    marginTop: 30,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#f9f9f9',
  },

  tableTitle: {
    fontWeight: 'bold',
    fontSize: 16,
    marginBottom: 10,
    textAlign: 'center',
  },

  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 5,
    borderBottomWidth: 1,
    borderColor: '#ddd',
  },

  headerRow: {
    backgroundColor: '#e6f0ff',
    borderBottomWidth: 2,
    borderColor: '#1e90ff',
  },

  cell: {
    flex: 1,
    textAlign: 'center',
  },

  printBtn: {
    marginTop: 10,
    padding: 10,
    backgroundColor: '#1e90ff',
    borderRadius: 8,
  },

  printBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    textAlign: 'center',
  },
});


