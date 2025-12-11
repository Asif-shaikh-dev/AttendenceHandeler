import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, Animated } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AnimatedBubbles from '../components/AnimatedBubbles';
import { Ionicons } from '@expo/vector-icons';
import axios from '../config/api';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SelectClass = () => {
    const [sessions, setSessions] = useState([]);
    const [loading, setLoading] = useState(true);
    const navigation = useNavigation();
    const [student, setStudent] = useState(null);
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(0.95)).current;

    useEffect(() => {
        const loadStudent = async () => {
            const id = await AsyncStorage.getItem('studentId');
            if (!id) return;
            const res = await axios.get(`/students/${id}`);
            setStudent(res.data);
        };
        loadStudent();
    }, []);

    const fetchSessions = useCallback(async () => {
        if (!student) return;

        try {
            setLoading(true);
            const res = await axios.get(`/sessions/active`, {
                params: {
                    year: student.year,
                    division: student.division,
                    department: student.department,
                },
            });

            setSessions(res.data || []);
            
            // Animate sessions appearance
                Animated.parallel([
                    Animated.timing(fadeAnim, {
                        toValue: 1,
                        duration: 800,
                        useNativeDriver: true,
                    }),
                    Animated.timing(slideAnim, {
                        toValue: 0,
                        duration: 600,
                        useNativeDriver: true,
                    })
                ]).start();
        } catch (err) {
            console.error('Error fetching sessions:', err);


            setSessions([]);
        } finally {
            setLoading(false);
        }
    }, [student, fadeAnim, slideAnim]);

    useEffect(() => {
        fetchSessions();
    }, [fetchSessions]);

    const handleSelect = (session) => {
        navigation.navigate('QRScanner', {
            division: student.division,
            department: student.department,
            teacherName: session.teacherName,
            subject: session.subject,
            sessionId: session.sessionId,
        });
    };

    const handleBack = () => {
        navigation.replace('Auth');
    };

    return (
        <LinearGradient
            colors={['#50a3a2', '#53e3a6']}
            style={styles.container}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
        >
            <AnimatedBubbles />
            <SafeAreaView style={styles.safeArea}>
                {/* Header Section */}
                <View style={styles.header}>
                    <TouchableOpacity onPress={handleBack} style={styles.backButton}>
                        <Ionicons name="arrow-back" size={24} color="white" />
                    </TouchableOpacity>
                    
                    <View style={styles.headerContent}>
                        <Ionicons name="school" size={32} color="white" />
                        <Text style={styles.headerTitle}>CLASS BOARD</Text>
                        <Text style={styles.headerSubtitle}>Active Sessions</Text>
                    </View>
                    
                    <TouchableOpacity onPress={fetchSessions} style={styles.refreshButton} disabled={loading}>
                        <Ionicons 
                            name={loading ? "refresh" : "refresh-outline"} 
                            size={24} 
                            color="white" 
                            style={loading ? styles.spinning : null}
                        />
                    </TouchableOpacity>
                </View>

                {/* Student Info Card */}
                {student && (
                    <View style={styles.studentCard}>
                        <View style={styles.studentAvatar}>
                            <Text style={styles.avatarText}>
                                {student.name.split(' ').map(n => n[0]).join('')}
                            </Text>
                        </View>
                        <View style={styles.studentInfo}>
                            <Text style={styles.studentName}>{student.name}</Text>
                            <Text style={styles.studentDetails}>
                                Roll: {student.rollNo} • {student.year} • Div {student.division}
                            </Text>
                            <Text style={styles.studentDepartment}>{student.department}</Text>
                        </View>
                        <View style={styles.statusBadge}>
                            <Ionicons name="checkmark-circle" size={20} color="#4CAF50" />
                        </View>
                    </View>
                )}

                {/* Sessions List */}
                <ScrollView 
                    style={styles.sessionsContainer}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.sessionsContent}
                >
                    {loading ? (
                        <View style={styles.loadingContainer}>
                            <ActivityIndicator size="large" color="white" />
                            <Text style={styles.loadingText}>Loading active sessions...</Text>
                        </View>
                    ) : sessions.length === 0 ? (
                        <Animated.View 
                            style={[
                                styles.emptyStateContainer,
                                { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }
                            ]}
                        >
                            <Ionicons name="calendar-outline" size={64} color="rgba(255,255,255,0.6)" />
                            <Text style={styles.emptyStateTitle}>No Active Sessions</Text>
                            <Text style={styles.emptyStateText}>
                                Check back later or contact your instructor
                            </Text>
                            <TouchableOpacity onPress={fetchSessions} style={styles.retryButton}>
                                <Ionicons name="refresh" size={18} color="white" />
                                <Text style={styles.retryText}>Try Again</Text>
                            </TouchableOpacity>
                        </Animated.View>
                    ) : (
                        <Animated.View 
                           
                        >
                            <Text style={styles.sessionsTitle}>
                                {sessions.length} Active Session{sessions.length !== 1 ? 's' : ''}
                            </Text>
                            
                            {sessions.map((session, index) => (
                                <TouchableOpacity
                                    key={index}
                                    style={styles.sessionCard}
                                    onPress={() => handleSelect(session)}
                                    activeOpacity={0.8}
                                >
                                    <View style={styles.sessionHeader}>
                                        <View style={styles.subjectBadge}>
                                            <Ionicons name="book" size={16} color="white" />
                                            <Text style={styles.subjectText}>{session.subject}</Text>
                                        </View>
                                        <View style={styles.liveBadge}>
                                            <View style={styles.liveDot} />
                                            <Text style={styles.liveText}>LIVE</Text>
                                        </View>
                                    </View>
                                    
                                    <View style={styles.sessionBody}>
                                        <View style={styles.teacherInfo}>
                                            <Ionicons name="person" size={20} color="#667eea" />
                                            <Text style={styles.teacherName}>
                                                {session.teacherName
                                                    ? session.teacherName.charAt(0).toUpperCase() + session.teacherName.slice(1)
                                                    : ''}
                                             </Text>

                                        </View>
                                        
                                        <View style={styles.sessionMeta}>
                                            <View style={styles.metaItem}>
                                                <Ionicons name="time" size={14} color="rgba(255,255,255,0.7)" />
                                                <Text style={styles.metaText}>Started recently</Text>
                                            </View>
                                            <View style={styles.metaItem}>
                                                <Ionicons name="location" size={14} color="rgba(255,255,255,0.7)" />
                                                <Text style={styles.metaText}>Location required</Text>
                                            </View>
                                        </View>
                                    </View>
                                    
                                    <View style={styles.sessionFooter}>
                                        <Text style={styles.joinText}>Tap to join session</Text>
                                        <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.7)" />
                                    </View>
                                </TouchableOpacity>
                            ))}


                            
                        </Animated.View>
                    )}
                </ScrollView>

                {/* Bottom Info */}
                <View style={styles.bottomInfo}>
                    <Ionicons name="information-circle" size={16} color="rgba(255,255,255,0.8)" />
                    <Text style={styles.bottomText}>
                        Sessions auto-refresh • Location verification required
                    </Text>
                </View>
            </SafeAreaView>
        </LinearGradient>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    safeArea: {
        flex: 1,
        paddingHorizontal: 20,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 20,
        paddingBottom: 30,
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(255,255,255,0.2)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerContent: {
        alignItems: 'center',
        flex: 1,
    },
    headerTitle: {
        fontSize: 24,
        fontWeight: '300',
        color: 'white',
        marginTop: 8,
        letterSpacing: 2,
    },
    headerSubtitle: {
        fontSize: 14,
        color: 'rgba(255,255,255,0.8)',
        marginTop: 4,
    },
    refreshButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(255,255,255,0.2)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    spinning: {
        transform: [{ rotate: '360deg' }],
    },
    studentCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.15)',
        borderRadius: 16,
        padding: 16,
        marginBottom: 24,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.2)',
    },
    studentAvatar: {
        width: 50,
        height: 50,
        borderRadius: 25,
        backgroundColor: 'rgba(255,255,255,0.3)',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 16,
    },
    avatarText: {
        fontSize: 18,
        fontWeight: 'bold',
        color: 'white',
    },
    studentInfo: {
        flex: 1,
    },
    studentName: {
        fontSize: 18,
        fontWeight: '600',
        color: 'white',
        marginBottom: 4,
    },
    studentDetails: {
        fontSize: 14,
        color: 'rgba(255,255,255,0.8)',
        marginBottom: 2,
    },
    studentDepartment: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.6)',
        fontWeight: '500',
    },
    statusBadge: {
        marginLeft: 12,
    },
    sessionsContainer: {
        flex: 1,
    },
    sessionsContent: {
        paddingBottom: 20,
    },
    loadingContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 60,
    },
    loadingText: {
        color: 'white',
        marginTop: 16,
        fontSize: 16,
    },
    emptyStateContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 60,
    },
    emptyStateTitle: {
        fontSize: 24,
        fontWeight: '300',
        color: 'white',
        marginTop: 24,
        marginBottom: 12,
    },
    emptyStateText: {
        fontSize: 16,
        color: 'rgba(255,255,255,0.7)',
        textAlign: 'center',
        lineHeight: 24,
        marginBottom: 32,
    },
    retryButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.2)',
        paddingHorizontal: 24,
        paddingVertical: 12,
        borderRadius: 25,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.3)',
    },
    retryText: {
        color: 'white',
        marginLeft: 8,
        fontSize: 16,
        fontWeight: '500',
    },
    sessionsTitle: {
        fontSize: 18,
        fontWeight: '500',
        color: 'white',
        marginBottom: 20,
        textAlign: 'center',
    },
    sessionCard: {
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderRadius: 16,
        padding: 20,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: '#50a3a2',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 12,
        // elevation: 4,
    },
    sessionHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
    },
    subjectBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.2)',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 16,
    },
    subjectText: {
        color: 'white',
        fontSize: 14,
        fontWeight: '600',
        marginLeft: 6,
    },
    liveBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FF4444',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 12,
    },
    liveDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: 'white',
        marginRight: 6,
    },
    liveText: {
        color: 'white',
        fontSize: 12,
        fontWeight: 'bold',
    },
    sessionBody: {
        marginBottom: 16,
    },
    teacherInfo: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
    },
    teacherName: {
        fontSize: 18,
        fontWeight: '600',
        color: 'white',
        marginLeft: 10,
    },
    sessionMeta: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    metaItem: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    metaText: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.7)',
        marginLeft: 6,
    },
    sessionFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 16,
        borderTopWidth: 1,
        borderTopColor: 'rgba(255,255,255,0.1)',
    },
    joinText: {
        fontSize: 16,
        color: 'white',
        fontWeight: '500',
    },
    bottomInfo: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 16,
    },
    bottomText: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.8)',
        marginLeft: 8,
        textAlign: 'center',
    },
});
export default SelectClass;
