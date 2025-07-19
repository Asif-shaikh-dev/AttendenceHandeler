import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, SafeAreaView
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from '../config/api';
import Toast from 'react-native-toast-message';

export default function TeacherHistoryScreen() {
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [division, setDivision] = useState('A');

  const fetchHistory = async () => {
    try {
      setLoading(true);
      const info = await AsyncStorage.getItem('teacherInfo');
      const teacher = JSON.parse(info);
      const res = await axios.get(
        `/teachers/history/${teacher.teacherId}?division=${division}&year=${teacher.year}`
      );
      

      const sortedHistory = (res.data.history || []).map(session => ({
        ...session,
        students: session.students.sort(
          (a, b) => parseInt(a.rollNo || '0') - parseInt(b.rollNo || '0')
        )
      }));
      setHistory(sortedHistory);
    } catch (err) {
      console.error(err);
      Toast.show({ type: 'error', text1: 'Failed to load history' });
    } finally {
      setLoading(false);
    }
  };
  // history.forEach((session, idx) => {
  //   const sortedStudents = session.students.sort(
  //     (a, b) => parseInt(a.rollNo) - parseInt(b.rollNo)
  //   );
  
  //   console.log(`\nSession ${idx + 1}: ${session.date}`);
  //   sortedStudents.forEach(student => {
  //     console.log(`  Roll No: ${student.rollNo}, Name: ${student.name}, Status: ${student.status}`);
  //   });
  // });
  

  // console.log(history.students?.list)
  useEffect(() => {
    fetchHistory();
  }, [division]);

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.heading}>Attendance Table</Text>

      {/* Division Switcher */}
      <View style={styles.divSwitch}>
        <TouchableOpacity
          style={[styles.divBtn, division === 'A' && styles.activeDiv]}
          onPress={() => setDivision('A')}
        >
          <Text>Div A</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.divBtn, division === 'B' && styles.activeDiv]}
          onPress={() => setDivision('B')}
        >
          <Text>Div B</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="blue" />
      ) : (
        <ScrollView vertical>
          <View>
            {history.length === 0 ? (
              <Text>No records found.</Text>
            ) : (
              history.map((session, idx) => (
                <View key={idx} style={styles.tableBlock}>
                  <Text style={styles.tableHeader}>
                    {session.subject} - {session.date} ({session.presentCount}/{session.total})
                  </Text>
                  <View style={styles.tableRow}>
                    <Text style={styles.cell}>Roll No</Text>
                    <Text style={styles.cell}>Name</Text>
                    <Text style={styles.cell}>Status</Text>
                  </View>
                  {session.students.map((s, i) => (
                    <View key={i} style={styles.tableRow}>
                      <Text style={styles.cell}>{s.rollNo}</Text>
                      <Text style={styles.cell}>{s.name}</Text>

                      <Text
                        style={[
                          styles.cell,
                          {
                            color: s.status === 'P' ? 'green' : 'red',
                            fontWeight: 'bold',
                          },
                        ]}
                      >
                        {s.status}
                      </Text>
                    </View>
                  ))}
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12, backgroundColor: '#fff' },
  heading: { fontSize: 20, fontWeight: 'bold', marginBottom: 10, textAlign: 'center' },
  divSwitch: { flexDirection: 'row', justifyContent: 'center', marginBottom: 10 },
  divBtn: {
    borderWidth: 1,
    borderColor: '#999',
    padding: 10,
    marginHorizontal: 5,
    borderRadius: 6,
  },
  activeDiv: {
    backgroundColor: '#e0f2ff',
    borderColor: '#1e90ff',
  },
  tableBlock: {
    marginBottom: 20,
    // backgroundColor:'red',
    borderBottomWidth: 1,
    // textAlign: 'center',
    
    borderColor: '#ddd',
    paddingBottom: 8,
  },
  tableHeader: {
    fontWeight: 'bold',
    marginBottom: 6,
    textAlign: 'center',
    fontSize: 16,
  },
  tableRow: {
    
    flexDirection: 'row',
    justifyContent: 'center',
    borderBottomWidth: 0.5,
    borderColor: '#ddd',
    paddingVertical: 4,
  
    // backgroundColor: '#f9f9f9',
  },
  cell: {
    width: 100,
    gap: 10,
  
    textAlign: 'center',
  },
});
