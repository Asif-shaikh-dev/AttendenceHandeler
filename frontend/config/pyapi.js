import axios from 'axios';
const instance = axios.create({
  baseURL: "https://kindly-verified-hare.ngrok-free.app/api", // replace with your IP + backend port
});

export default instance;
