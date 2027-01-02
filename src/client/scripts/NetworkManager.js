import { io } from "socket.io-client";
import { createLocalConnection } from "./LocalSocket.js";
import { startGameServer } from "../../server/gameServer.js";
import * as CANNON from "cannon-es";
import * as THREE from "three";

import { NetworkObject } from "./classes/NetworkObject.js";
import { ComputerDisplay } from "./classes/ComputerDisplay.js";
import * as Chat from "./chat.js";
import { ModelObject } from "./classes/ModelObject.js";
import * as State from "./state.js";
import * as UI from "./ui.js";
import { Ray } from "./classes/Ray.js";
import { Construct } from "./classes/Construct.js";

let ip = "localhost";

const queryString = window.location.search;
const urlParams = new URLSearchParams(queryString);
let newIp = urlParams.get("ip");
const isSingleplayer = urlParams.get("mode") === "singleplayer";

let socket;
let stopLocalServer = null;
let connected = false;
let loadedConstructs = false;

if (isSingleplayer) {
  State.setState("starting_local_server");
  const local = createLocalConnection();
  socket = local.clientSocket;

  // Wait 5s to match your existing player-initialization timing
  setTimeout(() => {
    stopLocalServer = startGameServer(local.mockIO);
    // Trigger the client's "connect" handler once the local server starts
    socket.connect();
  }, 5000);
} else {
  State.setState("connecting_to_server");
  if (newIp) ip = newIp; // Public Server
  socket = io(`http://${ip}:3000`);

  // Make sure the client waits for player initialization to connect
  socket.disconnect();
  setTimeout(() => {
    socket.connect();
  }, 5000);
}

export let localPlayer = null; // The player on the local computer
export let playerList = {}; // List of players shared from the server
let playerObjs = {}; // List of physical player objects

export let objs = [];

export let constructs = {};

let justJoined = true;
setTimeout(function () {
  justJoined = false;
}, 2000);

// Set the local player
export function initialize(playerObj) {
  localPlayer = playerObj;
}

socket.on("connect", () => {
  console.log(`Connected with ID: ${socket.id}`);
  localPlayer.networkId = socket.id;
  connected = true;
  State.setState("loading_simulation");
  socket.emit("requestAllConstructs");
});

socket.on("disconnect", () => {
  leaveGame();
});

export function setOffline() {
  socket = io("http://localhost:3000");
}

export function leaveGame() {
  if (stopLocalServer) {
    stopLocalServer();
    stopLocalServer = null;
  }
  window.open(`index.html`, "_self");
}
socket.on("disconnectRequest", () => {
  leaveGame();
});

// Sends only current player's info to the server
export function sendInfoToServer(player) {
  if (!connected) return;
  socket.emit("playerUpdate", player.infoToSend);
}

// Spawns new player object for a new payer
function createPlayerObj(newPlayer) {
  playerObjs[newPlayer.networkId] = new ModelObject(
    "assets/model/player.gltf",
    1,
    new CANNON.Body({
      mass: 0,
      shape: new CANNON.Cylinder(0.6, 0.6, 1.5, 8),
    }),
    localPlayer.game,
  );
  playerObjs[newPlayer.networkId].bodyOffset.y = -0.25;
}

// Removes a player entirely from the game
function removePlayerObj(playerNetId) {
  let player = playerObjs[playerNetId]; // Player to be removed
  console.log(player);
  localPlayer.game.scene.remove(player.mesh); // Remove player model
  //player.material.dispose(); // Dispose of model texture
  localPlayer.game.world.removeBody(player.body); // Remove physics body
  delete playerObjs[playerNetId]; // Delete JS object
}

// Updates all player objects and creates new ones if necessary
function updatePlayerObjs() {
  let playersArr = Object.keys(playerList);
  let playerObjsArr = Object.keys(playerObjs);
  let updated = {};
  for (let i = 0; i < playersArr.length; i++) {
    let p = playerList[playersArr[i]];
    let obj = playerObjs[playerObjsArr[i]];
    // If no player object exists:
    if (obj == undefined) {
      createPlayerObj(p);
      continue;
    }
    // Update Position
    obj.setPosition(p.position.x, p.position.y + 0.5, p.position.z);

    if (p.rotation) {
      obj.setRotation(0, p.rotation._y - Math.PI / 2, 0);
    }

    updated[playersArr[i]] = true;
  }
  for (let i = 0; i < playerObjsArr.length; i++) {
    if (!updated[playerObjsArr[i]]) removePlayerObj(playerObjsArr[i]);
  }
}

// Receive information from the server about players
socket.on("playerClientUpdate", (players) => {
  playerList = {}; // Reset player list to delete old players
  let playersArr = Object.keys(players);

  let playerListContainer = document.getElementById("playerListContainer");
  playerListContainer.innerHTML = "";

  for (let i = 0; i < playersArr.length; i++) {
    let p = players[playersArr[i]];

    playerListContainer.innerHTML += `<div class="playerListElement" id="playerList-${p.networkId}">${p.username}</div>`;

    if (p.networkId == socket.id)
      // Skip local player
      continue; // NOTE: Local Player is NOT stored in the player list
    playerList[playersArr[i]] = p; // Update player with new info from server
  }

  document.getElementById(`playerList-${socket.id}`).style.color = "lime";

  updatePlayerObjs(); // Update the physical objects to reflect info
});

socket.on("removePlayer", (playerNetId) => {
  let playerToRemove = playerList[playerNetId];
  removePlayerObj(playerToRemove);
});

let tps = 0;
let lastObjectUpdate = performance.now();
// When the server sends NetworkObject updates
socket.on("objectUpdates", (updatedObjs) => {
  let updatedObjKeys = Object.keys(updatedObjs);
  for (let i = 0; i < updatedObjKeys.length; i++) {
    let obj = objs[updatedObjKeys[i]];
    if (!obj) {
      // Create New Object
      objs[updatedObjKeys[i]] = new NetworkObject(updatedObjs[updatedObjKeys[i]].id, updatedObjs[updatedObjKeys[i]].resourceId);
      // Add object body to client game, mesh is added later to account for loading times
      localPlayer.game.world.addBody(objs[updatedObjKeys[i]].object.body);
    } else {
      // Add object mesh to client game
      if (objs[updatedObjKeys[i]].waitingToBeAddedToGame) localPlayer.game.scene.add(objs[updatedObjKeys[i]].object.mesh);

      // Update Existing Object
      objs[updatedObjKeys[i]].updateFromServer(updatedObjs[updatedObjKeys[i]]);
    }
  }

  // Check for objects that no longer exist
  let objKeys = Object.keys(objs);
  for (let i = 0; i < objKeys.length; i++) {
    if (!updatedObjs[objKeys[i]]) {
      localPlayer.game.scene.remove(objs[objKeys[i]].object.mesh);
      localPlayer.game.world.removeBody(objs[objKeys[i]].object.body);
      delete objs[objKeys[i]];
    }
  }

  if (State.currentState <= State.getStateId("loading_simulation"))
    setTimeout(function () {
      State.setState("ready");
    }, 1500);

  let currentTime = performance.now();
  tps = Math.round(1000 / (currentTime - lastObjectUpdate));
  lastObjectUpdate = currentTime;
  //console.log(tps);
});

export function moveNetworkObject(id, position) {
  socket.emit("moveNetworkObject", { id, position });
}

// Request updates from the simulation

export function requestSimulationUpdate() {
  socket.emit("requestSimulationUpdate"); // Updates networked objects
  socket.emit("requestPlayerInfo", socket.id); // Gets info for the current player
  socket.emit("requestNewChatMessages"); // Gets all new chat messages
  socket.emit("requestAllCpuLocations");
  socket.emit("requestRays");
  socket.emit("requestAllConstructPosData"); // Requests all the updated positions and rotations of constructs
}

/////////////// CPU Functions ///////////////

export let cpus = {}; // List of all CPUs

// Determine what CPU screens are nearby for rendering
let nearbyCpus = {};
export let closestCpu = {
  id: null,
  distance: null,
};
socket.on("receiveAllCpuLocations", (data) => {
  let dataKeys = Object.keys(data);
  document.getElementById("tooltip").innerHTML = ""; // Start with a blank tooltip

  // Reset before each check
  closestCpu = {
    id: null,
    distance: null,
  };
  for (let i = 0; i < dataKeys.length; i++) {
    // Determine how far away the monitor is
    if (!localPlayer) {
      closestCpu = {
        id: dataKeys[i],
        distance: null,
      };
      break;
    }

    //console.log(data[dataKeys[i]]);
    let distance = new THREE.Vector3().copy(data[dataKeys[i]]).distanceTo(localPlayer.position);

    // Determine the closest monitor
    if (!closestCpu.distance || distance < closestCpu.distance) {
      closestCpu.id = dataKeys[i];
      closestCpu.distance = distance;
    }

    // Only nearby monitors are rendered
    if (distance < 100) {
      nearbyCpus[dataKeys[i]] = true;

      // Tooltip Prompt
      if (distance < 4) {
        if (!localPlayer.typing) document.getElementById("tooltip").innerHTML = "Press / to type";
        else document.getElementById("tooltip").innerHTML = "Press / to leave";
      }
    } else if (nearbyCpus[dataKeys[i]]) delete nearbyCpus[dataKeys[i]];
  }
  // TODO: CHECK FOR CPUS THAT NO LONGER EXIST

  if (Object.keys(nearbyCpus).length > 0) socket.emit("requestCpuData", nearbyCpus); // Request the data for all nearby CPUs
});

socket.on("receiveCpuData", (data) => {
  let dataKeys = Object.keys(data);
  for (let i = 0; i < dataKeys.length; i++) {
    let newCpuData = data[dataKeys[i]];
    // Create Computer Display
    if (!cpus[dataKeys[i]]) {
      cpus[dataKeys[i]] = new ComputerDisplay(
        dataKeys[i], // ID
        localPlayer.game, // Game to place the monitor in
        localPlayer.game.cssScene, // CSS scene to display the screen content
        data[dataKeys[i]].resolution.x, // Resolution of the screen
        data[dataKeys[i]].resolution.y,
      );
    }

    cpus[dataKeys[i]].setPosition(newCpuData.position.x, newCpuData.position.y, newCpuData.position.z);
    cpus[dataKeys[i]].setRotation(newCpuData.rotation._x, newCpuData.rotation._y, newCpuData.rotation._z);
    /*if (newCpuData.rowToUpdate >= 0) {
      cpus[dataKeys[i]].newPixels[newCpuData.rowToUpdate] = newCpuData.pixels;
      cpus[dataKeys[i]].updateRow(newCpuData.rowToUpdate);
      cpus[dataKeys[i]].updateLight();
      cpus[dataKeys[i]].printScanLine(newCpuData.rowToUpdate);
    }*/
  }
});

// Sends CPU input to the server for processing
export function sendInputToCpu(cpuId, inputChar) {
  socket.emit("cpuInput", cpuId, inputChar);
}

document.addEventListener("keydown", function (e) {
  if (!localPlayer.typing) return;

  let k = e.key;

  // Send characters to closest CPU
  sendInputToCpu(closestCpu.id, k.toLowerCase());
});

export function requestCpuRowData(cpuId, row) {
  socket.emit("requestCpuRowData", cpuId, row);
}

socket.on("sendCpuRowData", (cpuId, row, rowData) => {
  cpus[cpuId].updateRowNEW(row, rowData);
});

/////////////////////////////////////////////

socket.on("playerInfoUpdate", (playerInfo) => {
  if (!playerInfo) return;
  UI.setElement("health", playerInfo.health);
  if (playerInfo.health <= 0) {
    //window.location.reload();
    localPlayer.setPosition(0, -1, 0);
  }
});

socket.on("sendNewChatMessages", (messages) => {
  for (let i = 0; i < messages.length; i++) Chat.log(messages[i].message, messages[i].color);
});

export function sendResetRequest() {
  socket.emit("resetSimulation");
}

export function shootRay(ray) {
  socket.emit("shootRay", ray);
}

let currentRays = {};

socket.on("rayUpdate", (rays) => {
  // Creating and updating visual rays
  let rayKeys = Object.keys(rays);

  for (let i = 0; i < rayKeys.length; i++) {
    let currentRay = rays[rayKeys[i]];

    if (!currentRays[rayKeys[i]]) {
      // Wait to display the ray until it is not too close to the player
      if (localPlayer.position.distanceTo(currentRay.position) > 2.5)
        currentRays[rayKeys[i]] = new Ray(currentRay.position, currentRay.direction, localPlayer.game);
      else continue;
    }

    // Updating the position of the ray to reflect the server
    let oldPos = currentRays[rayKeys[i]].object.position;
    let newPos = currentRay.position;
    let travelSpeed = 0.5;
    currentRays[rayKeys[i]].object.position.set(
      oldPos.x + (newPos.x - oldPos.x) * travelSpeed,
      oldPos.y + (newPos.y - oldPos.y) * travelSpeed,
      oldPos.z + (newPos.z - oldPos.z) * travelSpeed,
    );
  }

  // Deleting rays that no longer exist
  let currentRayKeys = Object.keys(currentRays);

  for (let i = 0; i < currentRayKeys.length; i++) {
    if (!rays[currentRayKeys[i]]) {
      currentRays[currentRayKeys[i]].remove();
      delete currentRays[currentRayKeys[i]];
    }
  }
});

// Receives all constructs from server at once and loads them
socket.on("sendAllConstructs", (newConstructs) => {
  let cKeys = Object.keys(newConstructs);
  for (let i = 0; i < cKeys.length; i++) {
    let c = newConstructs[cKeys[i]];
    constructs[cKeys[i]] = new Construct(c, localPlayer.game);
  }
  loadedConstructs = true;
});

function isPointInBodyOBB(body, point) {
  if (!body.shapes || body.shapes.length === 0) {
    return false;
  }

  // Transform the world point into the body's local (unrotated) space
  const localPoint = new CANNON.Vec3();
  body.pointToLocalFrame(point, localPoint);

  // Compute the combined local AABB from all shapes attached to the body
  const localAABB = new CANNON.AABB();
  const shapeAABB = new CANNON.AABB();
  let initialized = false;

  for (let i = 0; i < body.shapes.length; i++) {
    const shape = body.shapes[i];
    const offset = body.shapeOffsets[i] || new CANNON.Vec3();
    const orientation = body.shapeOrientations[i] || new CANNON.Quaternion();

    // Calculate this individual shape's AABB in the body's local frame
    shape.calculateWorldAABB(offset, orientation, shapeAABB.lowerBound, shapeAABB.upperBound);

    if (!initialized) {
      localAABB.copy(shapeAABB);
      initialized = true;
    } else {
      localAABB.extend(shapeAABB);
    }
  }

  //Check if the local point is inside the local AABB
  return (
    localPoint.x >= localAABB.lowerBound.x &&
    localPoint.x <= localAABB.upperBound.x &&
    localPoint.y >= localAABB.lowerBound.y &&
    localPoint.y <= localAABB.upperBound.y &&
    localPoint.z >= localAABB.lowerBound.z &&
    localPoint.z <= localAABB.upperBound.z
  );
}

socket.on("sendAllConstructPosData", (newConstructs) => {
  if (!loadedConstructs) return;
  let cKeys = Object.keys(newConstructs);
  for (let i = 0; i < cKeys.length; i++) {
    let c = newConstructs[cKeys[i]];

    let con = constructs[cKeys[i]];
    con.position = c.position;
    con.rotation = c.rotation;

    let recall = 0.1;

    let bounds = new THREE.Box3(
      new THREE.Vector3(con.bounds.x[0] + con.body.position.x, con.bounds.y[0] + con.body.position.y, con.bounds.z[0] + con.body.position.z), // min (x, y, z)
      new THREE.Vector3(con.bounds.x[1] + con.body.position.x, con.bounds.y[1] + con.body.position.y, con.bounds.z[1] + con.body.position.z), // max (x, y, z)
    );

    const isInside = isPointInBodyOBB(con.body, localPlayer.gameObject.body.position);

    if (isInside) {
      let delta = {
        x: c.position.x - con.body.position.x,
        y: c.position.y - con.body.position.y,
        z: c.position.z - con.body.position.z,
      };
      localPlayer.gameObject.body.position.x += delta.x * recall;
      localPlayer.gameObject.body.position.y += delta.y * recall;
      localPlayer.gameObject.body.position.z += delta.z * recall;
    }

    con.update();
  }
});
