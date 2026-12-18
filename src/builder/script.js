// Endian Map Builder - Rat Lab Studio 2026

import * as THREE from "three";
import Stats from "three/examples/jsm/libs/stats.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

let constructs = [];
let newId = 0;

// FPS Counter Creation
let stats = new Stats();
document.body.append(stats.dom);

/////////////// Scene Setup ///////////////

let scene = new THREE.Scene();

let camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
let renderer = new THREE.WebGLRenderer();
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

let controls = new OrbitControls(camera, renderer.domElement);

camera.position.set(-25, 5, -25);
camera.lookAt(new THREE.Vector3(0, 0, 0));
controls.update();

window.addEventListener("resize", function () {
  let width = window.innerWidth;
  let height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

/////////////////////////////////////////////

/////////////// Lighting and Ambiance ///////////////

scene.add(new THREE.AmbientLight(0xffffff, 0.1));

let sun = new THREE.DirectionalLight();
sun.intensity = 0.5;
sun.position.set(-10, 50, -10);
sun.castShadow = true;
sun.shadow.camera.left = -50;
sun.shadow.camera.right = 50;
sun.shadow.camera.bottom = -50;
sun.shadow.camera.top = 50;
sun.shadow.camera.near = 0.1;
sun.shadow.camera.far = 100;
scene.add(sun);

/////////////////////////////////////////////

// Sets the camera to last stored position if there is data for it from today
function setCameraFromMemory() {
  let date = new Date();
  let currentDate = [date.getMonth() + 1, date.getDate(), date.getFullYear()];

  let setDate = "";
  if (localStorage.getItem("cameraSetTime")) setDate = localStorage.getItem("cameraSetTime").split("-");
  if (setDate.length > 0) {
    if (setDate[2] <= currentDate[2] && setDate[1] <= currentDate[1] && setDate[0] <= currentDate[0]) {
      let pos = localStorage.getItem("cameraPosition").split(",");
      controls.object.position.set(pos[0], pos[1], pos[2]);
      let tar = localStorage.getItem("cameraTarget").split(",");
      controls.target.set(tar[0], tar[1], tar[2]);
    }
  }
}
setCameraFromMemory();

function addConstruct(id, position, rotation) {
  let mesh = null;
  const loader = new GLTFLoader();
  loader.load(
    `assets/model/constructs/${id}.gltf`,
    (gltfScene) => {
      mesh = gltfScene.scene;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      // 48 in BlockBench ---> 60 in Three.js ---> BlockBench Models should be in 80% scale
      mesh.scale.set(20.2, 20.2, 20.2); // The added 0.2 is so the model renders above the physics object

      mesh.position.set(position.x, position.y + 1.25, position.z);
      mesh.name = `${id}-${newId}`;
      const oldMesh = mesh.getObjectByName("cube"); // Replace 'cube' with whatever it's currently named
      if (oldMesh) {
        oldMesh.name = mesh.name;
      }

      let cid = newId;
      newId++;
      constructs[cid] = new THREE.Group();
      constructs[cid].add(mesh);
      scene.add(constructs[cid]);

      buildFromInstructions(cid, id, position, rotation);
    },
    undefined,
    (error) => {
      console.error(error);
    },
  );
}

async function buildFromInstructions(cid, id, pos, rot) {
  try {
    const response = await fetch(`assets/constructs/${id}.json`);

    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }

    const data = await response.json();
    let instKeys = Object.keys(data.instructions);

    // Create GameObjects from instructions
    for (let i = 0; i < instKeys.length; i++) {
      let inst = data.instructions[i];
      let geo = new THREE.BoxGeometry(inst.shape[0], inst.shape[1], inst.shape[2]);
      let mat = new THREE.MeshStandardMaterial({
        color: COLOR_DEFAULT,
        transparent: true, // Required for opacity to take effect
        opacity: 0.25, // 0.0 = completely invisible, 1.0 = fully solid
      });
      let mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(inst.position.x, inst.position.y, inst.position.z);
      mesh.rotation.set(inst.rotation.x, inst.rotation.y, inst.rotation.z);
      /*mesh.position.x += pos.x;
      mesh.position.y += pos.y;
      mesh.position.z += pos.z;*/
      mesh.name = `${id}-${cid}-${i}`;
      constructs[cid].add(mesh);
    }
  } catch (error) {
    console.error("Failed to load JSON:", error);
  }
}

addConstruct("conTest", new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0));
//addConstruct("conTest", new THREE.Vector3(0, 10, 0), new THREE.Vector3(0, 0, 0));

let selectedObject = null;
let hoveredObject = null;
let grabbing = false;
let phySelectedObject = null;

// Colors
const COLOR_DEFAULT = 0xffffff;
const COLOR_HOVER = 0xdddddd;
const COLOR_SELECTED = 0xadd8e6;

// --- 3. RAYCASTING & INTERACTION ---
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

function getIntersections(event) {
  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  return raycaster.intersectObjects(scene.children, true);
}

// Handle Mouse Hover
window.addEventListener("pointermove", (event) => {
  const intersects = getIntersections(event);
  if (!grabbing) document.body.style.cursor = "grab";

  // Reset previous hovered object (unless it's the currently selected object)
  if (hoveredObject && hoveredObject !== selectedObject) {
    hoveredObject.material.color.setHex(COLOR_DEFAULT);
  }

  if (intersects.length > 0) {
    const topObject = intersects[0].object;

    // Apply hover color if it's not the currently selected object
    if (topObject !== selectedObject) {
      topObject.material.color.setHex(COLOR_HOVER);
      document.body.style.cursor = "pointer";
    }
    hoveredObject = topObject;
  } else {
    hoveredObject = null;
  }
});

// Handle Mouse Click
window.addEventListener("click", (event) => {
  const intersects = getIntersections(event);
  //document.getElementById("selected").innerHTML = "None";

  if (intersects.length > 0) {
    const clickedObject = intersects[0].object;

    // Deselect previously selected object
    if (selectedObject && selectedObject !== clickedObject) {
      selectedObject.material.color.setHex(COLOR_DEFAULT);
    }

    // Update selected object state and color
    selectedObject = clickedObject;
    let segments = clickedObject.name.split("-");
    if (segments.length > 2) selectedObject = constructs[segments[1]].getObjectByName(`${segments[0]}-${segments[1]}`).children[0].children[0];
    //console.log(selectedObject.children[0]);
    selectedObject.material.color.setHex(COLOR_SELECTED);

    phySelectedObject = constructs[selectedObject.name.split("-")[1]];

    document.getElementById("selected").innerHTML = selectedObject.name;
  } else {
    // Clicked on empty space: clear selection
    /*if (selectedObject) {
            selectedObject.material.color.setHex(COLOR_DEFAULT);
            selectedObject = null;
    }*/
  }
});

window.addEventListener("mousedown", (e) => {
  document.body.style.cursor = "grabbing";
  grabbing = true;
});

window.addEventListener("mouseup", (e) => {
  document.body.style.cursor = "grab";
  grabbing = false;
});

let shift = false;
let speed = 0.1,
  shiftSpeed = speed * 10;

window.addEventListener("keydown", (e) => {
  switch (e.key.toLowerCase()) {
    case "arrowup":
      move("forward");
      break;
    case "arrowdown":
      move("backward");
      break;
    case "arrowleft":
      move("left");
      break;
    case "arrowright":
      move("right");
      break;
    case "w":
      move("up");
      break;
    case "s":
      move("down");
      break;
    case "shift":
      shift = true;
      break;
  }
});

window.addEventListener("keyup", (e) => {
  if (e.key == "Shift") shift = false;
});

function move(dir) {
  if (!phySelectedObject) return;

  let s = speed;
  if (shift) s = shiftSpeed;

  switch (dir) {
    case "forward":
      phySelectedObject.position.z += s;
      break;
    case "backward":
      phySelectedObject.position.z -= s;
      break;
    case "left":
      phySelectedObject.position.x += s;
      break;
    case "right":
      phySelectedObject.position.x -= s;
      break;
    case "up":
      phySelectedObject.position.y += s;
      break;
    case "down":
      phySelectedObject.position.y -= s;
      break;
  }
}
document.move = move;

function del() {
  let index = selectedObject.name.split("-")[1];

  scene.remove(constructs[index]);
  constructs[index] = null;

  document.getElementById("selected").innerHTML = "None";
  selectedObject = null;
}
document.del = del;

/////////////// Loop ///////////////

setInterval(async function () {
  // Store Camera Information:
  let cameraPos = controls.object.position;
  localStorage.setItem("cameraPosition", `${cameraPos.x},${cameraPos.y},${cameraPos.z}`);
  let cameraTar = controls.target;
  localStorage.setItem("cameraTarget", `${cameraTar.x},${cameraTar.y},${cameraTar.z}`);
  let date = new Date();
  localStorage.setItem("cameraSetTime", `${date.getMonth() + 1}-${date.getDate()}-${date.getFullYear()}`);

  stats.update(); // FPS Counter
  controls.update();
  renderer.render(scene, camera);
}, 0);

/////////////////////////////////////////////
