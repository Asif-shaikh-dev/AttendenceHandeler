import axios from 'axios';

const instance = axios.create({
  baseURL: 'http://192.168.221.103:5000/api', // replace with your IP + backend port
});

export default instance;
