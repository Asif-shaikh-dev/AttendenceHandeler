import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, SafeAreaView, Button, Platform, StatusBar
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AnimatedBubbles from '../components/AnimatedBubbles';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from '../config/api';
import Toast from 'react-native-toast-message';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { BackHandler } from 'react-native';

import { useNavigation } from '@react-navigation/native';
import TextTicker from 'react-native-text-ticker';
import { File, Directory } from 'expo-file-system';

export default function TeacherHistoryScreen() {
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [division, setDivision] = useState('A');
  const [printMode, setPrintMode] = useState(false);
  const [defaultersMode, setDefaultersMode] = useState(false);
  const [visibleStudentCounts, setVisibleStudentCounts] = useState({});
  const [teacherName, setTeacherName] = useState('');
  const navigation = useNavigation();



  useEffect(() => {
    const backAction = () => {
      navigation.navigate('TeacherQR'); // Go to specific page
      return true; // Prevent default back behavior
    };
  
    const backHandler = BackHandler.addEventListener(
      'hardwareBackPress',
      backAction
    );
  
    return () => backHandler.remove(); // Cleanup
  }, []);
  



  const handleSessionScroll = (e, idx, totalStudents) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    const isCloseToBottom =
      layoutMeasurement.height + contentOffset.y >= contentSize.height - 20;

    if (isCloseToBottom && visibleStudentCounts[idx] < totalStudents) {
      setVisibleStudentCounts(prev => ({
        ...prev,
        [idx]: Math.min(prev[idx] + 20, totalStudents), // load next 20
      }));
    }
  };

  const fetchHistory = async () => {
    setLoading(true);
    try {
      // Step 1: get teacher info
      const info = await AsyncStorage.getItem('teacherInfo');
      if (!info) {
        return Toast.show({ type: 'error', text1: 'Please login again (teacher info missing)' });
      }
      const teacher = JSON.parse(info);
      setTeacherName(teacher.name);

      let rawHistory = [];
      try {
        // Step 2: fetch teacher's history
        const res = await axios.get(
          `/teachers/history/${teacher.teacherId}?division=${division}&year=${teacher.year}`
        );
        rawHistory = res.data.history || [];
      } catch (err) {
        console.error("Error fetching history:", err);
        return Toast.show({ type: 'error', text1: 'Failed to fetch teacher history' });
      }

      let templateStudents = [];
      try {
        // Step 3: fetch student template
        const templateRes = await axios.get(
          `/students/template?division=${division}&year=${teacher.year}`
        );
        templateStudents = templateRes?.data?.students || [];
      } catch (err) {
        console.error("Error fetching student template:", err);
        return Toast.show({ type: 'error', text1: 'Failed to fetch student template' });
      }

      // Step 4: merge history + template
      try {
        const mergedHistory = rawHistory.map(session => {
          const presentRollNos = session.students.map(s => s.rollNo.toString());
          const missingStudents = templateStudents.filter(
            tmpl => !presentRollNos.includes(tmpl.rollNo.toString())
          );
          const extraAbsent = missingStudents.map(ms => ({
            name: ms.name,
            rollNo: ms.rollNo,
            status: 'A',
          }));
          const fullStudentList = [...session.students, ...extraAbsent].sort(
            (a, b) => parseInt(a.rollNo.toString()) - parseInt(b.rollNo.toString())
          );

          return {
            ...session,
            students: fullStudentList,
            presentCount: fullStudentList.filter(s => s.status === 'P').length,
            total: fullStudentList.length,
            subject: session.subject || 'Unknown',
          };
        });

        setHistory(mergedHistory);

        // Step 5: initialize visible counts
        const initialCounts = {};
        mergedHistory.forEach((session, idx) => {
          initialCounts[idx] = 20; // Start with 20 students per session
        });
        setVisibleStudentCounts(initialCounts);

      } catch (err) {
        console.error("Error merging history:", err);
        Toast.show({ type: 'error', text1: 'Failed to process history data' });
      }

    } catch (err) {
      console.error("Unexpected error:", err);
      Toast.show({ type: 'error', text1: 'Unexpected error while loading history' });
    } finally {
      setLoading(false);
    }
  };

  const printTableHTML = async (students, sessions, subject, title = "Attendance Sheet") => {
    students.sort((a, b) => a.rollNo - b.rollNo);
    const html = `
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          table {
            width: 100%;
            border-collapse: collapse;
            font-family: sans-serif;
            font-size: 10px;
          }
          th, td {
            border: 1px solid #000;
            padding: 4px;
            text-align: center;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          th {
            background-color: #f2f2f2;
          }
          .present { color: green; font-weight: bold; }
          .absent { color: red; font-weight: bold; }
        </style>
      </head>
      <body>
        <h1>${title} - ${subject || "Unknown Subject"}</h1>
        <table>
          <thead>
            <tr>
              <th>Roll No</th>
              ${sessions.map(s => `<th>${s.date}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${students.map(student => `
              <tr>
                <td>${student.rollNo}</td>
                ${sessions.map(s => {
                    const entry = s.students?.find(stu => stu.rollNo === student.rollNo);
                    const status = entry?.status || 'A';
                    const className = status === 'P' ? 'present' : 'absent';
                    return `<td class="${className}">${status}</td>`;
                  }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </body>
    </html>
  `;
    try {
      const path = FileSystem.documentDirectory + "attendance.html";

      // Legacy API — works without errors!
      await FileSystem.writeAsStringAsync(path, html, { encoding: "utf8" });

      await Sharing.shareAsync(path, {
        mimeType: "text/html",
        dialogTitle: "Print or Share",
      });

    } catch (error) {
      console.error('Error sharing HTML:', error);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [division]);

  const getUniqueStudents = () => {
    const map = new Map();
    history.forEach(session => {
      session.students.forEach(s => {
        if (!map.has(s.rollNo)) {
          map.set(s.rollNo, { rollNo: s.rollNo, name: s.name });
        }
      });
    });
    return Array.from(map.values()).sort((a, b) => a.rollNo - b.rollNo);
  };

  const getDefaulters = () => {
    const students = getUniqueStudents();
    return students.filter(student => {
      const absentCount = history.reduce((count, session) => {
        const entry = session.students.find(s => s.rollNo === student.rollNo);
        return count + (entry?.status === 'A' ? 1 : 0);
      }, 0);
      return absentCount >= 2;
    });
  };

  const renderPrintableTable = () => {
    const students = getUniqueStudents();
    return (
      <View style={styles.printContainer}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <ScrollView style={{ maxHeight: 500 }} showsVerticalScrollIndicator={true}>
          <View style={styles.tableContainer}>
            <View style={[styles.tableRow, styles.headerRow]}>
              <Text style={[styles.cell, styles.headerCell]}>Roll No</Text>
              <Text style={[styles.cell, styles.headerCell, styles.nameCell]}>Name</Text>
              {history.map((session, i) => (
                <Text
                  key={i}
                  style={[styles.cell, styles.headerCell, styles.dateCell]}
                >
                  {session.date}
                </Text>
              ))}
            </View>
    
            {students.map((student, i) => (
              <View key={i} style={styles.tableRow}>
                <Text style={[styles.cell, styles.rollCell]}>{student.rollNo}</Text>
                <Text style={[styles.cell, styles.nameCell]}>{student.name}</Text>
                {history.map((session, j) => {
                  const entry = session.students.find(s => s.rollNo === student.rollNo);
                  const status = entry?.status || 'A';
                  return (
                    <Text
                      key={j}
                      style={[
                        styles.cell,
                        styles.statusCell,
                        {
                          color: status === 'P' ? '#10b981' : '#ef4444',
                          fontWeight: 'bold',
                        },
                      ]}
                    >
                      {status}
                    </Text>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>
      </ScrollView>
    </View>
    
    );
  };

  const renderDefaulters = () => {
    const defaulters = getDefaulters();
    if (defaulters.length === 0) {
      return (
        <View style={styles.noDefaultersContainer}>
          <Text style={styles.noDefaultersText}>🎉 No defaulters found!</Text>
          <Text style={styles.noDefaultersSubtext}>All students have good attendance</Text>
        </View>
      );
    }
    return (
      <View style={styles.defaultersContainer}>
        <View style={[styles.tableRow, styles.headerRow]}>
          <Text style={[styles.cell, styles.headerCell]}>Roll No</Text>
          <Text style={[styles.cell, styles.headerCell]}>Name</Text>
        </View>
        <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={true}>
          {defaulters.map((student, i) => (
            <View key={i} style={styles.tableRow}>
              <Text style={styles.cell}>{student.rollNo}</Text>
              <Text style={styles.cell}>{student.name}</Text>
            </View>
          ))}
  </ScrollView>

      </View>
    );
  };

  const goBack = () => {
    navigation.navigate('TeacherQR');
  };

  return (
    <LinearGradient
      colors={['#50a3a2', '#53e3a6']}
      style={styles.gradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      <AnimatedBubbles />
      <SafeAreaView style={styles.container}>
        
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={goBack}>
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
          
     
        </View>

        {/* Division Switcher */}
        <View style={styles.divSelect}>
          {['A', 'B'].map(d => (
            <TouchableOpacity
              key={d}
              style={[
                styles.divBtn,
                division === d ? styles.activeDivBtn : styles.inactiveDivBtn
              ]}
              onPress={() => {
                setDivision(d);
                setDefaultersMode(false);
                setPrintMode(false);
              }}
            >
              <Text style={{
                color: division === d ? '#fff' : '#64748b',
                fontWeight: '500',
                fontSize: 16
              }}>
                Division {d}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Action Buttons */}
        <View style={styles.actionsRow}>
          <TouchableOpacity 
            style={[styles.actionBtn, printMode && styles.activeActionBtn]} 
            onPress={() => setPrintMode(!printMode)}
          >
            <Text style={styles.actionText}>
              {printMode ? '📋 Sessions' : '🖨 Print View'}
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.actionBtn, defaultersMode && styles.activeActionBtn]} 
            onPress={() => setDefaultersMode(!defaultersMode)}
          >
            <Text style={styles.actionText}>
              {defaultersMode ? '📋 Sessions' : '⚠ Defaulters'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Print Buttons */}
        {(printMode || defaultersMode) && history.length > 0 && (
          <View style={styles.printButtonsContainer}>
            {printMode && (
              <TouchableOpacity
                style={styles.printBtn}
                onPress={() =>
                  printTableHTML(getUniqueStudents(), history, history[0]?.subject || 'Unknown Subject')
                }
              >
                <Text style={styles.printBtnText}>📄 Export Attendance Sheet</Text>
              </TouchableOpacity>
            )}
            
            {defaultersMode && (
              <TouchableOpacity
                style={styles.printBtn}
                onPress={() =>
                  printTableHTML(getDefaulters(), history, history[0]?.subject || 'Unknown Subject', "Defaulters List")
                }
              >
                <Text style={styles.printBtnText}>📄 Export Defaulters List</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Content */}
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#fff" />
            <Text style={styles.loadingText}>Loading attendance history...</Text>
          </View>
        ) : printMode ? (
          renderPrintableTable()
        ) : defaultersMode ? (
          renderDefaulters()
        ) : (
          <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
            {history.length === 0 ? (
              <View style={styles.noDataContainer}>
                <Text style={styles.noDataText}>📝 No attendance records found</Text>
                <Text style={styles.noDataSubtext}>Records will appear here once attendance is taken</Text>
              </View>
            ) : (
              <View style={styles.sessionsContainer}>
                {history.slice(-6).map((session, idx) => (
                  <View key={idx} style={styles.sessionCard}>
                    <View style={styles.sessionHeader}>
                      <Text style={styles.sessionTitle}>
                        {session.subject} - Division {session.division}
                      </Text>
                      <Text style={styles.sessionDate}>{session.date}</Text>
                      <View style={styles.attendanceStats}>
                        <Text style={styles.presentCount}>
                          Present: {session.presentCount}
                        </Text>
                        <Text style={styles.totalCount}>
                          Total: {session.total}
                        </Text>
                        <Text style={styles.percentageText}>
                          ({Math.round((session.presentCount / session.total) * 100)}%)
                        </Text>
                      </View>
                    </View>
                    
                    <View style={styles.studentTableHeader}>
                      <Text style={styles.tableHeaderText}>Roll No</Text>
                      <Text style={styles.tableHeaderText}>Name</Text>
                      <Text style={styles.tableHeaderText}>Status</Text>
                    </View>
                    
                    <ScrollView
                      style={styles.studentList}
                      nestedScrollEnabled
                      onScroll={(e) => handleSessionScroll(e, idx, session.total)}
                      scrollEventThrottle={16}
                      showsVerticalScrollIndicator={true}
                    >
                      {session.students.slice(0, visibleStudentCounts[idx] || 20).map((student, i) => (
                        <View key={i} style={styles.studentRow}>
                          <Text style={styles.studentRoll}>{student.rollNo}</Text>
                          <Text style={styles.studentName}>{student.name}</Text>
                          <Text style={[
                            styles.studentStatus,
                            { 
                              color: student.status === 'P' ? '#10b981' : '#ef4444',
                              backgroundColor: student.status === 'P' ? '#d1fae5' : '#fee2e2'
                            }
                          ]}>
                            {student.status === 'P' ? 'Present' : 'Absent'}
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight + 10 : 20,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    paddingHorizontal: 5,
  },
  backButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    paddingVertical: 8,
    paddingHorizontal: 15,
    borderRadius: 20,
    elevation: 2,
  },
  backButtonText: {
    color: '#50a3a2',
    fontSize: 16,
    fontWeight: '500',
  },
  tickerText: {
    fontSize: 16,
    fontWeight: '400',
    color: '#fff',
    flex: 1,
    marginLeft: 15,
  },
  divSelect: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 20,
    gap: 15,
  },
  divBtn: {
    paddingVertical: 12,
    paddingHorizontal: 25,
    borderRadius: 25,
    elevation: 3,
    minWidth: 120,
    alignItems: 'center',
  },
  activeDivBtn: {
    backgroundColor: 'rgba(32, 34, 36, 0.9)',
  },
  inactiveDivBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 15,
    gap: 10,
  },
  actionBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    flex: 1,
    paddingVertical: 12,
    borderRadius: 15,
    elevation: 2,
  },
  activeActionBtn: {
    backgroundColor: 'rgba(32, 34, 36, 0.9)',
  },
  actionText: {
    color: '#50a3a2',
    fontWeight: '500',
    textAlign: 'center',
    fontSize: 16,
  },
  printButtonsContainer: {
    marginBottom: 15,
  },
  printBtn: {
    backgroundColor: '#53e3a6',
    paddingVertical: 12,
    borderRadius: 15,
    elevation: 2,
    marginBottom: 10,
  },
  printBtnText: {
    color: '#fff',
    fontWeight: '600',
    textAlign: 'center',
    fontSize: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '500',
    marginTop: 15,
  },
  scrollView: {
    flex: 1,
  },
  noDataContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 50,
  },
  noDataText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '500',
    textAlign: 'center',
  },
  noDataSubtext: {
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 10,
    opacity: 0.8,
  },
  sessionsContainer: {
    paddingBottom: 20,
  },
  sessionCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 20,
    marginBottom: 20,
    elevation: 5,
    overflow: 'hidden',
  },
  sessionHeader: {
    backgroundColor: '#50a3a2',
    padding: 15,
  },
  sessionTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 5,
  },
  sessionDate: {
    color: '#fff',
    fontSize: 14,
    opacity: 0.9,
    marginBottom: 10,
  },
  attendanceStats: {
    flexDirection: 'row',
    gap: 15,
    alignItems: 'center',
  },
  presentCount: {
    color: '#d1fae5',
    fontSize: 14,
    fontWeight: '500',
  },
  totalCount: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
  percentageText: {
    color: '#53e3a6',
    fontSize: 14,
    fontWeight: '600',
  },
  studentTableHeader: {
    flexDirection: 'row',
    backgroundColor: '#f8fafc',
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  tableHeaderText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
    textAlign: 'center',
  },
  studentList: {
    maxHeight: 200,
  },
  studentRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  studentRoll: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
    textAlign: 'center',
  },
  studentName: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
    textAlign: 'center',
  },
  studentStatus: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },
  // Print mode styles
  printContainer: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 20,
    marginBottom: 50,
    elevation: 5,
  },
  tableContainer: {
    padding: 15,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    paddingVertical: 8,
  },
  headerRow: {
    backgroundColor: '#50a3a2',
    borderRadius: 10,
    marginBottom: 5,
  },
  cell: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12,
    color: '#374151',
    textAlign: 'center',
  },
  headerCell: {
    color: '#fff',
    fontWeight: '600',
  },
  rollCell: {
    width: 60,
    fontWeight: '500',
  },
  nameCell: {
    width: 120,
  },
  dateCell: {
    width: 80,
  },
  statusCell: {
    width: 80,
    fontWeight: '600',
  },
  // Defaulters styles
  defaultersContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 20,
    padding: 15,
    elevation: 5,
  },
  noDefaultersContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 20,
    padding: 40,
    elevation: 5,
  },
  noDefaultersText: {
    fontSize: 24,
    fontWeight: '600',
    color: '#10b981',
    textAlign: 'center',
    marginBottom: 10,
  },
  noDefaultersSubtext: {
    fontSize: 16,
    color: '#6b7280',
    textAlign: 'center',
  },
});