import axios from 'axios';


const instance = axios.create({
  // baseURL: 'https://attendencehandeler.onrender.com/api', 
  baseURL: 'http://10.77.250.103:5000/api',
});

export default instance;

// start_servers.bat