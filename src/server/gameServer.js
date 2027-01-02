// src/server/gameServer.js
import * as Simulation from "./simulation/simulation.js";
import { Player } from "./simulation/objects/Player.js";
import { CPU } from "./cpu/cpu.js";

export let players = {}; // All players currently connected
export let playerBodyIds = {};
export let playerInfo = {};
export let cpus = {}; // All CPUs in the scene

export let activeRays = {}; // List of all rays that have been shot but not yet resolved

let movingObjects = []; // Objects that are currently being moved by a player

export function startGameServer(io) {
  // Called when the socket connection is created
  io.on("connection", (socket) => {
    console.log(socket.id + " connected");

    /////////////// Player Management ///////////////

    socket.on("playerUpdate", (player) => {
      if (!players[player.networkId]) {
        players[player.networkId] = new Player(player.networkId);
        Simulation.game.world.addBody(players[player.networkId].object.body);

        playerBodyIds[players[player.networkId].object.body.id] = player.networkId;

        playerInfo[player.networkId] = {
          health: 100,
        };

        sendMessageToAllPlayers({
          message: `${player.username} joined the game`,
          color: "lime",
        });
      }

      players[player.networkId].updateFromServer(player);

      let playerKeys = Object.keys(players);
      let playerData = {};
      for (let i = 0; i < playerKeys.length; i++) {
        playerData[playerKeys[i]] = players[playerKeys[i]].getData();
      }

      socket.emit("playerClientUpdate", playerData);
    });

    socket.on("requestPlayerInfo", (networkId) => {
      socket.emit("playerInfoUpdate", playerInfo[networkId]);
    });

    socket.on("disconnect", () => {
      console.log(`${socket.id} disconnected`);
      if (players[socket.id]) {
        Simulation.game.world.removeBody(players[socket.id].object.body);
        sendMessageToAllPlayers({
          message: `${players[socket.id].username} left the game`,
          color: "tomato",
        });
        socket.emit("removePlayer", socket.id);
      }
      try {
        delete playerBodyIds[players[socket.id].object.body.id];
        delete players[socket.id];
      } catch {
        console.error(`Unable to delete player "${socket.id}"`);
      }
    });

    /////////////////////////////////////////////

    socket.on("requestSimulationUpdate", () => {
      let objKeys = Object.keys(Simulation.objects);
      let compressedObjs = {};
      for (let i = 0; i < objKeys.length; i++) compressedObjs[objKeys[i]] = Simulation.objects[objKeys[i]].compress();

      socket.emit("objectUpdates", compressedObjs);
    });

    socket.on("requestSimulationForView", () => {
      let objKeys = Object.keys(Simulation.objects);
      let compressedObjs = {};
      for (let i = 0; i < objKeys.length; i++) compressedObjs[objKeys[i]] = Simulation.objects[objKeys[i]].compress();

      let playerKeys = Object.keys(players);
      let compressedPlayers = {};
      for (let i = 0; i < playerKeys.length; i++) compressedPlayers[playerKeys[i]] = players[playerKeys[i]].getData();

      let constructKeys = Object.keys(Simulation.constructs);
      let compressedConstructs = {};
      for (let i = 0; i < constructKeys.length; i++) compressedConstructs[constructKeys[i]] = Simulation.constructs[constructKeys[i]].compress();

      socket.emit("sendSimulationSceneForView", {
        objects: compressedObjs,
        players: compressedPlayers,
        constructs: compressedConstructs,
      });
    });

    socket.on("requestAllConstructs", () => {
      let constructKeys = Object.keys(Simulation.constructs);
      let compressedConstructs = {};
      for (let i = 0; i < constructKeys.length; i++) compressedConstructs[constructKeys[i]] = Simulation.constructs[constructKeys[i]].compress();
      socket.emit("sendAllConstructs", compressedConstructs);
    });

    socket.on("requestAllConstructPosData", () => {
      let constructKeys = Object.keys(Simulation.constructs);
      let compressedConstructs = {};
      for (let i = 0; i < constructKeys.length; i++) compressedConstructs[constructKeys[i]] = Simulation.constructs[constructKeys[i]].getPosData();
      socket.emit("sendAllConstructPosData", compressedConstructs);
    });

    /////////////// Networked Objects ///////////////

    socket.on("moveNetworkObject", (data) => {
      movingObjects = [data];
      Simulation.moveNetworkObjects(movingObjects);
    });

    /////////////// CPU Management ///////////////

    socket.on("requestAllCpuLocations", () => {
      let data = {};
      let cpuKeys = Object.keys(cpus);
      for (let i = 0; i < cpuKeys.length; i++) data[cpuKeys[i]] = Simulation.cpus[`cpu${cpuKeys[i]}`].object.position;
      socket.emit("receiveAllCpuLocations", data);
    });

    socket.on("requestCpuData", (requestedCpus) => {
      let data = {};
      let rKeys = Object.keys(requestedCpus);

      for (let i = 0; i < rKeys.length; i++) {
        if (!cpus[rKeys[i]]) continue;
        data[rKeys[i]] = cpus[rKeys[i]].getData();
        data[rKeys[i]].position = Simulation.cpus[`cpu${rKeys[i]}`].object.position;
        data[rKeys[i]].rotation = Simulation.cpus[`cpu${rKeys[i]}`].object.rotation;
      }

      if (rKeys.length > 0) socket.emit("receiveCpuData", data);
    });

    socket.on("cpuInput", (cpuId, inputChar) => {
      if (cpus[cpuId]) cpus[cpuId].typeChar(inputChar);
    });

    socket.on("requestCpuRowData", (cpuId, row) => {
      let rowData = cpus[cpuId].gpu.getRowData(row);
      socket.emit("sendCpuRowData", cpuId, rowData.row, rowData.data);
    });

    /////////////// Chat and Console ///////////////

    socket.on("sendMessageToServer", (message) => {
      sendMessageToAllPlayers(message);
    });

    socket.on("requestNewChatMessages", () => {
      if (players[socket.id]) {
        socket.emit("sendNewChatMessages", players[socket.id].newChatMessages);
        players[socket.id].newChatMessages = [];
      }
    });

    /////////////// Rays ///////////////

    socket.on("shootRay", (ray) => {
      activeRays[new Date().getTime()] = ray;
    });

    socket.on("requestRays", () => {
      socket.emit("rayUpdate", Simulation.currentRayPositions);
    });

    socket.on("resetSimulation", () => {
      sendMessageToAllPlayers({
        message: `WARNING: Simulation Resetting...`,
        color: "tomato",
      });
      Simulation.reset();
    });
  });

  // Cleanup function if the player exits singleplayer
  return () => {
    players = {};
    playerBodyIds = {};
    playerInfo = {};
    activeRays = {};
  };
}

export function createCpu(id) {
  cpus[id] = new CPU(id);
}

export function sendMessageToAllPlayers(message) {
  let playerKeys = Object.keys(players);
  for (let i = 0; i < playerKeys.length; i++) players[playerKeys[i]].newChatMessages.push(message);
}

// In the future I would like this to teleport the player as well
export function respawnPlayer(player) {
  setTimeout(() => {
    playerInfo[player].health = 100;
  }, 500);
}
