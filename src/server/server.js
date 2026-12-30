// src/server/server.js
import * as Socket from "socket.io";
import { startGameServer } from "./gameServer.js";

const io = new Socket.Server(3000, {
  cors: {
    origin: "*", // Allows connections from the same network
  },
});

startGameServer(io);

// Re-export so Simulation / other server files importing from server.js still work
export {
  players,
  playerBodyIds,
  playerInfo,
  cpus,
  activeRays,
  createCpu,
  sendMessageToAllPlayers,
} from "./gameServer.js";