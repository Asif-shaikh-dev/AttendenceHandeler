import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, SafeAreaView, KeyboardAvoidingView, Platform, ActivityIndicator,
  ScrollView
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from '../config/api';
import Toast from 'react-native-toast-message';
import { useNavigation } from '@react-navigation/native';

export default function AuthScreen() {
  const navigation = useNavigation();
  const [blocked, setBlocked] = useState(false);
  const [blockTime, setBlockTime] = useState(null);
  const [loading, setLoading] = useState(false);

  const [isRegister, setIsRegister] = useState(true);
  const [form, setForm] = useState({
    name: '', email: '', password: '',
    department: '', division: '', class: '', rollNo: ''
  });

  const handleChange = (field, value) => {
    setForm({ ...form, [field]: value });
  };

  const showToast = (type, msg) => {
    Toast.show({ type, text1: msg, position: 'top' });
  };
  useEffect(() => {
    const checkBlock = async () => {
      const blockedUntil = await AsyncStorage.getItem('blockedUntil');
      if (blockedUntil && Date.now() < parseInt(blockedUntil)) {
        const mins = Math.ceil((parseInt(blockedUntil) - Date.now()) / 60000);
        setBlocked(true);
        setBlockTime(mins);

        // Auto unblock when time passes
        setTimeout(() => {
          setBlocked(false);
          setBlockTime(null);
        }, parseInt(blockedUntil) - Date.now());
      } else {
        await AsyncStorage.removeItem('blockedUntil');
      }
    };

    checkBlock();
  }, []);

  const handleSubmit = async () => {
    if (!form.email || !form.password || (isRegister && (!form.name || !form.class || !form.department || !form.division || !form.rollNo))) {
      return showToast('error', 'Please fill all fields');
    }
    setLoading(true);
    try {
      if (isRegister) {
        await axios.post('/students/register', form);
        showToast('success', 'Registered! Now login');
        setIsRegister(false);
      } else {
        const res = await axios.post('/students/login', {
          email: form.email,
          password: form.password,
        });

        const blockedUntil = await AsyncStorage.getItem('blockedUntil');
        if (blockedUntil && Date.now() < parseInt(blockedUntil)) {
          const mins = Math.ceil((parseInt(blockedUntil) - Date.now()) / 60000);
          showToast('error', `Blocked. Try again in ${mins} minute(s)`);
          return;
        }

        await AsyncStorage.setItem('token', res.data.token);
        await AsyncStorage.setItem('studentId', res.data.student._id);

        showToast('success', 'Login successful');
        navigation.replace('QRScanner');
      }
    } catch (err) {
      const msg = err?.response?.data?.message || 'Error occurred';
      //   console.error('Auth error:', err);
      showToast('error', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}
          keyboardShouldPersistTaps="handled"
        >
          {blocked && (
            <View style={styles.warningBox}>
              <Text style={styles.blockText}>Attendance already marked.</Text>
              <Text style={styles.blockText}>Please wait {blockTime} minute(s).</Text>
            </View>
          )}

          <TouchableOpacity
            style={styles.teacherBtn}
            onPress={() => !blocked && navigation.navigate('TeacherLogin')}
            disabled={blocked || loading}
          >
            <Text style={[{ color: 'blue' }, blocked && { opacity: 0.5, color: 'red' }]}>Teacher?</Text>
          </TouchableOpacity>

          <Text style={styles.heading}>{isRegister ? 'Register' : 'Login'}</Text>

          {isRegister && (
            <>
              <TextInput editable={!blocked} style={styles.input} placeholder="Name" onChangeText={(text) => handleChange('name', text)} />
              <TextInput editable={!blocked} style={styles.input} placeholder="Class" onChangeText={(text) => handleChange('class', text)} />
              <TextInput editable={!blocked} style={styles.input} placeholder="Department (e.g. BSc CS)" onChangeText={(text) => handleChange('department', text)} />
              <TextInput editable={!blocked} style={styles.input} placeholder="Division (A or B)" onChangeText={(text) => handleChange('division', text)} />
              <TextInput editable={!blocked} style={styles.input} placeholder="Roll No" onChangeText={(text) => handleChange('rollNo', text)} />
            </>
          )}

          <TextInput
            style={styles.input}
            editable={!blocked}
            placeholder="Email"
            keyboardType="email-address"
            autoCapitalize="none"
            onChangeText={(text) => handleChange('email', text)}
          />
          <TextInput
            style={styles.input}
            editable={!blocked}
            placeholder="Password"
            secureTextEntry
            onChangeText={(text) => handleChange('password', text)}
          />

          <TouchableOpacity style={[styles.btn, blocked && { opacity: 0.5 }]} onPress={handleSubmit} disabled={blocked || loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{isRegister ? 'Register' : 'Login'}</Text>}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setIsRegister(!isRegister)} disabled={blocked || loading}>
            <Text style={{ color: 'gray', marginTop: 10 }}>
              {isRegister ? 'Already have an account? Login' : 'New here? Register'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 20 },
  heading: { fontSize: 28, fontWeight: 'bold', marginBottom: 20, alignSelf: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginBottom: 12 },
  btn: { backgroundColor: '#1e90ff', padding: 12, borderRadius: 8, marginTop: 10 },
  btnText: { color: 'white', fontWeight: 'bold', textAlign: 'center' },
  teacherBtn: { position: 'absolute', top: 40, right: 20 },
  warningBox: {
    marginBottom: 30,
    backgroundColor: '#ffefef',
    borderWidth: 1,
    borderColor: 'red',
    borderRadius: 10,
    padding: 15,
    alignItems: 'center',
  },
  blockText: {
    color: 'red',
    fontSize: 16,
    fontWeight: 'bold',
  },

});
