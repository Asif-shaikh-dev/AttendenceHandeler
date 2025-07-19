import axios from 'axios';
const instance = axios.create({
  baseURL: 'http:// 172.20.26.114:5000/api', // replace with your IP + backend port
});

export default instance;
