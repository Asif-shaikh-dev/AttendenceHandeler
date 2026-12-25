import axios from 'axios';
import Toast from 'react-native-toast-message';
import { getSession } from '../utils/session';
import { logout } from '../navigation/navigationRef';
import { showLook } from '../theme/look';

const baseURL = process.env.EXPO_PUBLIC_API_URL; // see .env.example
console.log(baseURL,"this is base url")
if (!baseURL) throw new Error('EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env');

const api = axios.create({ baseURL, timeout: 40000 });

api.interceptors.request.use((config) => {
  const token = getSession()?.token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Every answer from the server names the look the super admin chose.
const readLook = (response) => showLook(response?.headers?.['x-app-look']);

api.interceptors.response.use((response) => {
  readLook(response);
  return response;
}, (error) => {
  readLook(error.response);
  if (error.response?.status === 401 && getSession()) {
    logout();
    Toast.show({ type: 'error', text1: 'Please log in again' });
  }
  return Promise.reject(error);
});

// The message to show the user: from the server, from the network, or from our own code.
export const errorMessage = (error) => {
  if (error.response) return error.response.data?.message || 'Something went wrong. Please try again';
  if (error.isAxiosError) return 'Cannot reach the server. Check your internet';
  return error.message;
};

export default api;
