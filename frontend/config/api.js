import axios from 'axios';


const instance = axios.create({
  // baseURL: 'https://attendencehandeler.onrender.com/api', // replace with your IP + backend port
  baseURL: 'http://10.109.72.103:5000/api', // replace with your IP + backend port
});

export default instance;

// start_servers.bat