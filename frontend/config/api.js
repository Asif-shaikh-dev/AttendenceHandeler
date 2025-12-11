import axios from 'axios';


const instance = axios.create({
  baseURL: 'https://attendencehandeler.onrender.com/api', // replace with your IP + backend port
  // baseURL: 'https://attendence-backend-5xvl.onrender.com/api', // replace with your IP + backend port
  // baseURL: 'http://172.20.16.162:5000/api', // replace with your IP + backend port
});

export default instance;

// start_servers.bat