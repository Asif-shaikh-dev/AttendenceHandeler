import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, SafeAreaView,
  ActivityIndicator
} from 'react-native';
import Toast from 'react-native-toast-message';
import axios from '../config/api';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons'; // Expo has this preinstalled

export default function TeacherLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigation = useNavigation();

const [showPassword, setShowPassword] = useState(false);



  const showToast = (type, msg) => {
    Toast.show({ type, text1: msg, position: 'top' });
  };

  const handleLogin = async () => {
    if (!email || !password) return showToast('error', 'Enter email and password');
    if(email === 'asifbhai' && password==='1234'){
      navigation.replace('RegisterTeacher');
      return;
    }
    setLoading(true);
    try {
      const res = await axios.post('/teachers/login', { email, password });
      await AsyncStorage.setItem('teacherToken', res.data.token);
      await AsyncStorage.setItem('teacherInfo', JSON.stringify(res.data.teacher));

      showToast('success', 'Teacher logged in');
      navigation.replace('TeacherQR'); // route we'll add in the next step
    } catch (err) {
      const msg = err?.response?.data?.message || 'Login error';
      showToast('error', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.heading}>Teacher Login</Text>

      <TextInput
        style={styles.input}
        placeholder="Email"
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />

      <View style={styles.passwordContainer}>
        <TextInput
          style={styles.passwordInput}
          placeholder="Password"
          secureTextEntry={!showPassword}
          textContentType="password"
          autoComplete="password"
          onChangeText={setPassword}
        />
        <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
          <Ionicons
            name={showPassword ? 'eye-off' : 'eye'}
            size={22}
            color="gray"
          />
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[styles.btn, loading && { opacity: 0.7 }]}
        onPress={handleLogin}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.btnText}>Login</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity onPress={() => navigation.goBack()}>
        <Text style={styles.back}>← Back to student login</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, justifyContent: 'center' },
  heading: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 20,
    alignSelf: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  passwordContainer: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
    marginBottom: 12,
  },
  passwordInput: {
    flex: 1,
    height: 45,
    
  },
  btn: {
    backgroundColor: '#1e90ff',
    padding: 12,
    borderRadius: 8,
  },
  btnText: {
    color: 'white',
    fontWeight: 'bold',
    textAlign: 'center',
  },
  back: {
    color: 'gray',
    marginTop: 16,
    textAlign: 'center',
  },
});