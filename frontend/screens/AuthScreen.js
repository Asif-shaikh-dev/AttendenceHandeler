import React, { useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import AnimatedBubbles from '../components/AnimatedBubbles';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, SafeAreaView, KeyboardAvoidingView, Platform, ActivityIndicator,
  ScrollView
} from 'react-native';
import api, { errorMessage } from '../config/api';
import { setSession } from '../utils/session';
import Toast from 'react-native-toast-message';
import { Picker } from '@react-native-picker/picker';
import { useNavigation } from '@react-navigation/native';
import { THEME, getCardBackground } from '../theme/theme2';
import { Ionicons } from '@expo/vector-icons';

export default function AuthScreen() {
  const navigation = useNavigation();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  
  const [isRegister, setIsRegister] = useState(false);
  const [form, setForm] = useState({
    name: '', email: '', password: '',
    department: '', division: '', year: '', rollNo: ''
  });

  const handleChange = (field, value) => {
    setForm({ ...form, [field]: value });
  };

  const showToast = (type, msg) => {
    Toast.show({ type, text1: msg, position: 'top' });
  };

  const handleSubmit = async () => {
    if (!form.email || !form.password || (isRegister && (!form.name || !form.year || !form.department || !form.division || !form.rollNo))) {
      return showToast('error', 'Please fill all fields');
    }
    setLoading(true);
    try {
      if (isRegister) {
        await api.post('/students/register', form);
        showToast('success', 'Registered! Now login');
        setIsRegister(false);
      } else {
        const { data } = await api.post('/students/login', { email: form.email, password: form.password });
        setSession({ role: 'student', token: data.token, user: data.student });
        navigation.replace('SelectClass');
      }
    } catch (err) {
      showToast('error', errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (<>
    <LinearGradient
      colors={THEME.gradientColors}
      style={{ flex: 1 }}
      start={{ x: 1, y:1 }}
      end={{ x: 0, y: 0 }}
    >
      <AnimatedBubbles />
      <SafeAreaView style={{flex:1}}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
        >
          <ScrollView
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled"
          >
            <TouchableOpacity
              style={styles.teacherBtn}
              onPress={() => navigation.navigate('TeacherLogin')}
              disabled={loading}
            >
              <Text style={{ color: THEME.textColor }}>Teacher?</Text>
            </TouchableOpacity>

            <Text style={styles.heading}>{isRegister ? 'Register' : 'Login'}</Text>
            {isRegister && (
              <View style={styles.field}>
                <TextInput
                  style={styles.input}
                  placeholder="Name"
                  placeholderTextColor={THEME.textTertiary}
                  onChangeText={(text) => handleChange('name', text)}
                />
              </View>
            )}
            <View style={styles.field}>
              <TextInput
                style={styles.input}
                placeholder="Email"
                placeholderTextColor={THEME.textTertiary}
                keyboardType="email-address"
                autoCapitalize="none"
                onChangeText={(text) => handleChange('email', text)}
              />
            </View>

            <View style={styles.field}>
              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder="Password"
                  placeholderTextColor={THEME.textTertiary}
                  secureTextEntry={!showPassword}
                  textContentType="password"
                  autoComplete="password"
                  onChangeText={(text) => handleChange('password', text)}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                  <Ionicons
                    name={showPassword ? 'eye-off' : 'eye'}
                    size={22}
                    color={THEME.textSecondary}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {isRegister && (
              <>
                <View style={styles.field}>
                  <TextInput
                    style={styles.input}
                    placeholder="Roll No"
                    placeholderTextColor={THEME.textTertiary}
                    onChangeText={(text) => handleChange('rollNo', text)}
                    keyboardType="numeric"
                  />
                </View>

                <View style={styles.dropdownContainer}>
                  <Picker
                    selectedValue={form.year}
                    onValueChange={(value) => handleChange('year', value)}
                    style={{ color: THEME.textColor }}
                  >
                    <Picker.Item label="Select Year" value="" />
                    <Picker.Item label="FY" value="FY" />
                    <Picker.Item label="SY" value="SY" />
                    <Picker.Item label="TY" value="TY" />
                  </Picker>
                </View>

                <View style={styles.dropdownContainer}>
                  <Picker
                    selectedValue={form.department}
                    onValueChange={(value) => handleChange('department', value)}
                    style={{ color: THEME.textColor }}
                  >
                    <Picker.Item label="Select Department" value="" />
                    <Picker.Item label="BSC_CS" value="BSC_CS" />
                    <Picker.Item label="BCOM" value="BCOM" />
                    <Picker.Item label="BA" value="BA" />
                  </Picker>
                </View>

                <View style={styles.dropdownContainer}>
                  <Picker
                    selectedValue={form.division}
                    onValueChange={(value) => handleChange('division', value)}
                    style={{ color: THEME.textColor }}
                  >
                    <Picker.Item label="Select Division" value="" />
                    <Picker.Item label="A" value="A" />
                    <Picker.Item label="B" value="B" />
                  </Picker>
                </View>
              </>
            )}

            <TouchableOpacity style={styles.btn} onPress={handleSubmit} disabled={loading}>
              {loading ? <ActivityIndicator color="green" /> : <Text style={styles.btnText}>{isRegister ? 'Register' : 'Login'}</Text>}
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setIsRegister(!isRegister)} disabled={loading}>
              <Text style={{ color: THEME.textSecondary, marginTop: 10 }}>
                {isRegister ? 'Already have an account? Login' : 'New here? Register'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  </>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
    backgroundColor: 'transparent',
  },
  heading: {
    fontSize: 36,
    fontWeight: '300',
    color: THEME.textColor,
    marginBottom: 20,
  },
  input: {
    backgroundColor: getCardBackground(0.2),
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    textAlign: 'start',
    color: THEME.textColor,
    fontSize: 16,
  },
  passwordContainer: {
    backgroundColor: getCardBackground(0.2),
    borderRadius: 8,
    marginBottom: 12,
    flexDirection: 'row',
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  passwordInput: {
    flex: 1,
    height: 45,
    color: THEME.textColor,
    fontSize: 16,
  },
  btn: {
    backgroundColor: '#fff',
    width: 260,
    padding: 12,
    borderRadius: 8,
    marginTop: 10,
  },
  btnText: {
    color: '#53e3a6',
    fontWeight: 'bold',
    textAlign: 'center',
    fontSize: 18,
  },
  teacherBtn: {
    position: 'absolute',
    top: 40,
    right: 20,
    zIndex: 99,
  },
  field: {
    width: 260,
  },
  dropdownContainer: {
    backgroundColor: getCardBackground(0.2),
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 12,
    width: 260,
  },
});