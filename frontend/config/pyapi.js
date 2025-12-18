import axios from 'axios';
const instance = axios.create({
  // baseURL: "https://kindly-verified-hare.ngrok-free.app/api", // replace with your IP + backend port
  baseURL:"https://kmvhwb03-5001.inc1.devtunnels.ms/api",


  // baseURL:"https://zrcs8qwh-5001.inc1.devtunnels.ms/api",

  
});

export default instance;
