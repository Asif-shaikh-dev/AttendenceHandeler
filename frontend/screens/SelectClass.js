import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Animated,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import AnimatedBubbles from "../components/AnimatedBubbles";
import { Ionicons } from "@expo/vector-icons";
import axios from "../config/api";
import { useNavigation } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  THEME,
  getIconColor,
  getCardBackground,
  getBorderColor,
} from "../theme/theme2";

const SelectClass = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigation = useNavigation();
  const [student, setStudent] = useState(null);
  const [attendanceStats, setAttendanceStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(0.95)).current;
  const [toggleInfo, setToggleInfo] = useState(false);
  const expandAnim = useRef(new Animated.Value(0)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loadStudent = async () => {
      const id = await AsyncStorage.getItem("studentId");
      if (!id) return;
      const res = await axios.get(`/students/${id}`);
      setStudent(res.data);
      // Load attendance stats
      await fetchAttendanceStats(id);
    };
    loadStudent();
  }, []);

  const fetchAttendanceStats = async (studentId) => {
    try {
      setLoadingStats(true);
      const response = await axios.get(
        `/students/${studentId}/attendance-stats`
      );
      setAttendanceStats(response.data);
      console.log("Fetched attendance stats:", response.data);
    } catch (error) {
      console.error("Error fetching attendance stats:", error);
    } finally {
      setLoadingStats(false);
    }
  };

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
        }),
      ]).start();
    } catch (err) {
      console.error("Error fetching sessions:", err);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, [student, fadeAnim, slideAnim]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const toggleStudentInfo = () => {
    const toValue = toggleInfo ? 0 : 1;

    Animated.parallel([
      Animated.spring(expandAnim, {
        toValue,
        useNativeDriver: false,
        friction: 8,
        tension: 40,
      }),
      Animated.timing(rotateAnim, {
        toValue,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();

    setToggleInfo(!toggleInfo);
  };

  const expandHeight = expandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 400], // Increased height for subject-wise attendance
  });

  const rotateChevron = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "180deg"],
  });

  const handleSelect = (session) => {
    navigation.navigate("QRScanner", {
      division: student.division,
      department: student.department,
      teacherName: session.teacherName,
      subject: session.subject,
      sessionId: session.sessionId,
    });
  };

  const handleBack = () => {
    navigation.replace("Auth");
  };

  const getAttendanceColor = (percentage) => {
    if (percentage >= 75) return "#4CAF50";
    if (percentage >= 60) return "#FF9800";
    return "#F44336";
  };

  const getAttendanceIcon = (percentage) => {
    if (percentage >= 75) return "checkmark-circle";
    if (percentage >= 60) return "warning";
    return "close-circle";
  };

  return (
    <LinearGradient colors={THEME.gradientColors} style={styles.container}>
      <AnimatedBubbles />
      <SafeAreaView style={styles.safeArea}>
        {/* Header Section */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={handleBack}>
            <Ionicons name="arrow-back" size={24} color={getIconColor()} />
          </TouchableOpacity>

          <View style={styles.headerContent}>
            <Text style={[styles.headerTitle, { color: THEME.textColor }]}>
              CLASS BOARD
            </Text>
            <Text
              style={[styles.headerSubtitle, { color: THEME.textSecondary }]}
            >
              Active Sessions
            </Text>
          </View>

          <TouchableOpacity
            style={styles.refreshButton}
            onPress={fetchSessions}
          >
            <Ionicons name="refresh" size={24} color={getIconColor()} />
          </TouchableOpacity>
        </View>

        {/* Student Info Card */}
        {student && (
          <View style={styles.studentCard}>
            <Pressable onPress={toggleStudentInfo}>
              <View style={styles.studentTopSection}>
                <View style={styles.studentAvatar}>
                  <Text style={[styles.avatarText, { color: THEME.textColor }]}>
                    {student.name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")}
                  </Text>
                </View>

                <View style={styles.studentInfo}>
                  <View style={styles.studentNameRow}>
                    <Text
                      style={[styles.studentName, { color: THEME.textColor }]}
                    >
                      {student.name}
                    </Text>
                    <Animated.View
                      style={{ transform: [{ rotate: rotateChevron }] }}
                    >
                      <Ionicons
                        name="chevron-down"
                        size={20}
                        color={getIconColor()}
                      />
                    </Animated.View>
                  </View>
                  <Text
                    style={[
                      styles.studentDetails,
                      { color: THEME.textSecondary },
                    ]}
                  >
                    Roll: {student.rollNo} • {student.year} • Div{" "}
                    {student.division}
                  </Text>
                  <Text
                    style={[
                      styles.studentDepartment,
                      { color: THEME.textTertiary },
                    ]}
                  >
                    {student.department}
                  </Text>

                  {/* Quick Stats Preview */}
                  {!loadingStats && attendanceStats?.overall && (
                    <View style={styles.quickStatsRow}>
                      <View style={styles.quickStat}>
                        <Ionicons
                          name={getAttendanceIcon(
                            parseFloat(attendanceStats.overall.percentage)
                          )}
                          size={14}
                          color={getAttendanceColor(
                            parseFloat(attendanceStats.overall.percentage)
                          )}
                        />
                        <Text
                          style={[
                            styles.quickStatText,
                            {
                              color: getAttendanceColor(
                                parseFloat(attendanceStats.overall.percentage)
                              ),
                            },
                          ]}
                        >
                          {attendanceStats.overall.percentage}%
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.quickStatLabel,
                          { color: THEME.textSecondary },
                        ]}
                      >
                        {attendanceStats.overall.attendedClasses}/
                        {attendanceStats.overall.totalClasses} Classes
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>

            {/* Expandable Section */}
            {/* Expandable Section */}
            <Animated.View
              style={[
                styles.expandableSection,
                {
                  maxHeight: expandHeight,
                  opacity: expandAnim,
                },
              ]}
            >
              <ScrollView
                style={styles.expandableScrollView}
                nestedScrollEnabled={true}
                showsVerticalScrollIndicator={false}
              >
                <View
                  style={[
                    styles.divider,
                    { backgroundColor: getBorderColor() },
                  ]}
                />

                {loadingStats ? (
                  <View style={styles.loadingStatsContainer}>
                    <ActivityIndicator size="small" color={getIconColor()} />
                    <Text
                      style={[
                        styles.loadingStatsText,
                        { color: THEME.textSecondary },
                      ]}
                    >
                      Loading attendance data...
                    </Text>
                  </View>
                ) : attendanceStats ? (
                  <>
                    {/* Overall Attendance */}
                    <View style={styles.statsSection}>
                      <Text
                        style={[
                          styles.statsSectionTitle,
                          { color: THEME.textColor },
                        ]}
                      >
                        Overall Attendance
                      </Text>

                      <View style={styles.overallStatsCard}>
                        <View style={styles.statRow}>
                          <Ionicons
                            name="school-outline"
                            size={18}
                            color={getIconColor()}
                          />
                          <Text
                            style={[
                              styles.statLabel,
                              { color: THEME.textSecondary },
                            ]}
                          >
                            Total Classes:
                          </Text>
                          <Text
                            style={[
                              styles.statValue,
                              { color: THEME.textColor },
                            ]}
                          >
                            {attendanceStats.overall.totalClasses}
                          </Text>
                        </View>

                        <View style={styles.statRow}>
                          <Ionicons
                            name="checkmark-done-outline"
                            size={18}
                            color={getIconColor()}
                          />
                          <Text
                            style={[
                              styles.statLabel,
                              { color: THEME.textSecondary },
                            ]}
                          >
                            Attended:
                          </Text>
                          <Text
                            style={[
                              styles.statValue,
                              { color: THEME.textColor },
                            ]}
                          >
                            {attendanceStats.overall.attendedClasses}
                          </Text>
                        </View>

                        <View style={styles.statRow}>
                          <Ionicons
                            name={getAttendanceIcon(
                              parseFloat(attendanceStats.overall.percentage)
                            )}
                            size={18}
                            color={getAttendanceColor(
                              parseFloat(attendanceStats.overall.percentage)
                            )}
                          />
                          <Text
                            style={[
                              styles.statLabel,
                              { color: THEME.textSecondary },
                            ]}
                          >
                            Percentage:
                          </Text>
                          <Text
                            style={[
                              styles.statValue,
                              styles.percentageValue,
                              {
                                color: getAttendanceColor(
                                  parseFloat(attendanceStats.overall.percentage)
                                ),
                              },
                            ]}
                          >
                            {attendanceStats.overall.percentage}%
                          </Text>
                        </View>

                        {attendanceStats.overall.isDefaulter && (
                          <View style={styles.defaulterWarning}>
                            <Ionicons
                              name="alert-circle"
                              size={16}
                              color="#F44336"
                            />
                            <Text style={styles.defaulterWarningText}>
                              Overall Defaulter - Below 75%
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>

                    {/* Subject-wise Attendance */}
                    <View style={styles.statsSection}>
                      <Text
                        style={[
                          styles.statsSectionTitle,
                          { color: THEME.textColor },
                        ]}
                      >
                        Subject-wise Attendance
                      </Text>

                      {attendanceStats.subjects &&
                      attendanceStats.subjects.length > 0 ? (
                        <View style={styles.subjectsContainer}>
                          {attendanceStats.subjects.map((subj, index) => (
                            <View key={index} style={styles.subjectCard}>
                              <View style={styles.subjectHeader}>
                                <View style={styles.subjectNameContainer}>
                                  <Ionicons
                                    name="book-outline"
                                    size={14}
                                    color={getIconColor()}
                                  />
                                  <Text
                                    style={[
                                      styles.subjectName,
                                      { color: THEME.textColor },
                                    ]}
                                  >
                                    {subj.subject}
                                  </Text>
                                </View>

                                <View
                                  style={[
                                    styles.subjectPercentageBadge,
                                    {
                                      backgroundColor:
                                        getAttendanceColor(
                                          parseFloat(subj.percentage)
                                        ) + "20",
                                    },
                                  ]}
                                >
                                  <Ionicons
                                    name={getAttendanceIcon(
                                      parseFloat(subj.percentage)
                                    )}
                                    size={12}
                                    color={getAttendanceColor(
                                      parseFloat(subj.percentage)
                                    )}
                                  />
                                  <Text
                                    style={[
                                      styles.subjectPercentageText,
                                      {
                                        color: getAttendanceColor(
                                          parseFloat(subj.percentage)
                                        ),
                                      },
                                    ]}
                                  >
                                    {subj.percentage}%
                                  </Text>
                                </View>
                              </View>

                              <View style={styles.subjectStats}>
                                <Text
                                  style={[
                                    styles.subjectStatsText,
                                    { color: THEME.textSecondary },
                                  ]}
                                >
                                  {subj.attendedClasses} / {subj.totalClasses}{" "}
                                  classes
                                </Text>

                                {subj.isDefaulter && (
                                  <View style={styles.subjectDefaulterBadge}>
                                    <Ionicons
                                      name="warning"
                                      size={10}
                                      color="#F44336"
                                    />
                                    <Text style={styles.subjectDefaulterText}>
                                      Defaulter
                                    </Text>
                                  </View>
                                )}
                              </View>

                              {/* Progress Bar */}
                              <View style={styles.progressBarContainer}>
                                <View
                                  style={[
                                    styles.progressBar,
                                    {
                                      width: `${Math.min(parseFloat(subj.percentage), 100)}%`,
                                      backgroundColor: getAttendanceColor(
                                        parseFloat(subj.percentage)
                                      ),
                                    },
                                  ]}
                                />
                              </View>
                            </View>
                          ))}
                        </View>
                      ) : (
                        <Text
                          style={[
                            styles.noDataText,
                            { color: THEME.textSecondary },
                          ]}
                        >
                          No subject-wise data available
                        </Text>
                      )}
                    </View>

                    {/* Student Details */}
                    <View style={styles.statsSection}>
                      <View style={styles.infoRow}>
                        <Ionicons
                          name="mail-outline"
                          size={16}
                          color={getIconColor(0.9)}
                        />
                        <Text
                          style={[
                            styles.infoLabel,
                            { color: THEME.textSecondary },
                          ]}
                        >
                          Email:
                        </Text>
                        <Text
                          style={[styles.infoValue, { color: THEME.textColor }]}
                        >
                          {student.email}
                        </Text>
                      </View>

                      {student.admissionYear && (
                        <View style={styles.infoRow}>
                          <Ionicons
                            name="calendar-outline"
                            size={16}
                            color={getIconColor(0.9)}
                          />
                          <Text
                            style={[
                              styles.infoLabel,
                              { color: THEME.textSecondary },
                            ]}
                          >
                            Admission Year:
                          </Text>
                          <Text
                            style={[
                              styles.infoValue,
                              { color: THEME.textColor },
                            ]}
                          >
                            {student.admissionYear}
                          </Text>
                        </View>
                      )}
                    </View>
                  </>
                ) : (
                  <Text
                    style={[styles.noDataText, { color: THEME.textSecondary }]}
                  >
                    Unable to load attendance data
                  </Text>
                )}
              </ScrollView>
            </Animated.View>
          </View>
        )}

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={getIconColor()} />
            <Text style={[styles.loadingText, { color: THEME.textColor }]}>
              Loading active sessions...
            </Text>
          </View>
        ) : sessions.length === 0 ? (
          <View style={styles.emptyStateContainer}>
            <Ionicons
              name="calendar-outline"
              size={80}
              color={getIconColor(0.3)}
            />
            <Text style={[styles.emptyStateTitle, { color: THEME.textColor }]}>
              No Active Sessions
            </Text>
            <Text
              style={[styles.emptyStateText, { color: THEME.textSecondary }]}
            >
              Check back later or contact your instructor
            </Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={fetchSessions}
            >
              <Ionicons name="refresh" size={20} color={getIconColor()} />
              <Text style={[styles.retryText, { color: THEME.textColor }]}>
                Try Again
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView
            style={styles.sessionsContainer}
            contentContainerStyle={styles.sessionsContent}
          >
            <Text style={[styles.sessionsTitle, { color: THEME.textColor }]}>
              {sessions.length} Active Session{sessions.length !== 1 ? "s" : ""}
            </Text>
            {sessions.map((session, index) => (
              <TouchableOpacity
                key={session.sessionId || index}
                style={styles.sessionCard}
                onPress={() => handleSelect(session)}
                activeOpacity={0.8}
              >
                <View style={styles.sessionHeader}>
                  <View style={styles.subjectBadge}>
                    <Ionicons name="book" size={14} color={getIconColor()} />
                    <Text
                      style={[styles.subjectText, { color: THEME.textColor }]}
                    >
                      {session.subject}
                    </Text>
                  </View>
                  <View style={styles.liveBadge}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveText}>LIVE</Text>
                  </View>
                </View>

                <View style={styles.sessionBody}>
                  <View style={styles.teacherInfo}>
                    <Ionicons
                      name="person-circle"
                      size={24}
                      color={getIconColor()}
                    />
                    <Text
                      style={[styles.teacherName, { color: THEME.textColor }]}
                    >
                      {session.teacherName
                        ? session.teacherName.charAt(0).toUpperCase() +
                          session.teacherName.slice(1)
                        : ""}
                    </Text>
                  </View>

                  <View style={styles.sessionMeta}>
                    <View style={styles.metaItem}>
                      <Ionicons
                        name="time"
                        size={14}
                        color={getIconColor(0.7)}
                      />
                      <Text
                        style={[
                          styles.metaText,
                          { color: THEME.textSecondary },
                        ]}
                      >
                        Started recently
                      </Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Ionicons
                        name="location"
                        size={14}
                        color={getIconColor(0.7)}
                      />
                      <Text
                        style={[
                          styles.metaText,
                          { color: THEME.textSecondary },
                        ]}
                      >
                        Location required
                      </Text>
                    </View>
                  </View>
                </View>

                <View
                  style={[
                    styles.sessionFooter,
                    { borderTopColor: getBorderColor(0.1) },
                  ]}
                >
                  <Text style={[styles.joinText, { color: THEME.textColor }]}>
                    Tap to join session
                  </Text>
                  <Ionicons
                    name="arrow-forward-circle"
                    size={24}
                    color={getIconColor()}
                  />
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {/* Bottom Info */}
        <View style={styles.bottomInfo}>
          <Ionicons
            name="information-circle"
            size={16}
            color={getIconColor(0.8)}
          />
          <Text style={[styles.bottomText, { color: THEME.textSecondary }]}>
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
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 20,
    paddingBottom: 30,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: getCardBackground(0.2),
    alignItems: "center",
    justifyContent: "center",
  },
  headerContent: {
    alignItems: "center",
    flex: 1,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "300",
    marginTop: 8,
    letterSpacing: 2,
  },
  headerSubtitle: {
    fontSize: 14,
    marginTop: 4,
  },
  refreshButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: getCardBackground(0.2),
    alignItems: "center",
    justifyContent: "center",
  },
  studentCard: {
    backgroundColor: getCardBackground(0.15),
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: getBorderColor(0.2),
  },
  studentTopSection: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  studentAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: getCardBackground(0.3),
    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,
  },
  avatarText: {
    fontSize: 18,
    fontWeight: "bold",
  },
  studentInfo: {
    flex: 1,
  },
  studentNameRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  studentName: {
    fontSize: 18,
    fontWeight: "600",
  },
  studentDetails: {
    fontSize: 14,
    marginBottom: 2,
  },
  studentDepartment: {
    fontSize: 12,
    fontWeight: "500",
  },
  expandableSection: {
    overflow: "hidden",
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  infoLabel: {
    fontSize: 13,
    marginLeft: 8,
    fontWeight: "500",
    minWidth: 110,
  },
  infoValue: {
    fontSize: 13,
    flex: 1,
  },
  attendanceValue: {
    fontWeight: "600",
  },
  defaulterText: {
    color: "#ff4444",
  },
  defaulterBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,68,68,0.2)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    marginTop: 8,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "rgba(255,68,68,0.3)",
  },
  defaulterLabel: {
    fontSize: 12,
    color: "#ff4444",
    fontWeight: "600",
    marginLeft: 6,
  },
  sessionsContainer: {
    flex: 1,
  },
  sessionsContent: {
    paddingBottom: 20,
  },
  loadingContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  },
  emptyStateContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
  },
  emptyStateTitle: {
    fontSize: 24,
    fontWeight: "300",
    marginTop: 24,
    marginBottom: 12,
  },
  emptyStateText: {
    fontSize: 16,
    textAlign: "center",
    lineHeight: 24,
    marginBottom: 32,
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: getCardBackground(0.2),
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: getBorderColor(0.3),
  },
  retryText: {
    marginLeft: 8,
    fontSize: 16,
    fontWeight: "500",
  },
  sessionsTitle: {
    fontSize: 18,
    fontWeight: "500",
    marginBottom: 20,
    textAlign: "center",
  },
  sessionCard: {
    backgroundColor: getCardBackground(0.1),
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#50a3a2",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
  },
  sessionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  subjectBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: getCardBackground(0.2),
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  subjectText: {
    fontSize: 14,
    fontWeight: "600",
    marginLeft: 6,
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FF4444",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "white",
    marginRight: 6,
  },
  liveText: {
    color: "white",
    fontSize: 12,
    fontWeight: "bold",
  },
  sessionBody: {
    marginBottom: 16,
  },
  teacherInfo: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  teacherName: {
    fontSize: 18,
    fontWeight: "600",
    marginLeft: 10,
  },
  sessionMeta: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaText: {
    fontSize: 12,
    marginLeft: 6,
  },
  sessionFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 16,
    borderTopWidth: 1,
  },
  joinText: {
    fontSize: 16,
    fontWeight: "500",
  },
  bottomInfo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
  },
  bottomText: {
    fontSize: 12,
    marginLeft: 8,
    textAlign: "center",
  },
  quickStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    gap: 8,
  },
  quickStat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  quickStatText: {
    fontSize: 13,
    fontWeight: "600",
  },
  quickStatLabel: {
    fontSize: 12,
  },
  loadingStatsContainer: {
    alignItems: "center",
    paddingVertical: 20,
  },
  loadingStatsText: {
    marginTop: 8,
    fontSize: 13,
  },
  statsSection: {
    marginBottom: 16,
  },
  statsSectionTitle: {
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 12,
  },
  overallStatsCard: {
    backgroundColor: getCardBackground(0.1),
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: getBorderColor(0.15),
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    gap: 8,
  },
  statLabel: {
    fontSize: 13,
    flex: 1,
  },
  statValue: {
    fontSize: 13,
    fontWeight: "600",
  },
  percentageValue: {
    fontSize: 15,
    fontWeight: "bold",
  },
  defaulterWarning: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(244, 67, 54, 0.1)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 4,
    gap: 6,
  },
  defaulterWarningText: {
    fontSize: 12,
    color: "#F44336",
    fontWeight: "600",
  },
  subjectsContainer: {
    gap: 10,
  },
  subjectCard: {
    backgroundColor: getCardBackground(0.08),
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: getBorderColor(0.1),
  },
  subjectHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  subjectNameContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  subjectName: {
    fontSize: 14,
    fontWeight: "600",
  },
  subjectPercentageBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  subjectPercentageText: {
    fontSize: 12,
    fontWeight: "bold",
  },
  subjectStats: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  subjectStatsText: {
    fontSize: 12,
  },
  subjectDefaulterBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(244, 67, 54, 0.15)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    gap: 3,
  },
  subjectDefaulterText: {
    fontSize: 10,
    color: "#F44336",
    fontWeight: "600",
  },
  progressBarContainer: {
    height: 4,
    backgroundColor: getBorderColor(0.2),
    borderRadius: 2,
    overflow: "hidden",
  },
  progressBar: {
    height: "100%",
    borderRadius: 2,
  },
  noDataText: {
    fontSize: 13,
    textAlign: "center",
    paddingVertical: 12,
  },
});

export default SelectClass;
