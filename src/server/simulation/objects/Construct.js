import * as THREE from "three";
import * as CANNON from "cannon-es";

const constructModules = typeof window !== "undefined" ? import.meta.glob("../constructs/*.json", { eager: true, import: "default" }) : {};

//import { readFile } from "node:fs/promises";

export class Construct {
  constructor(id, position, rotation, game) {
    this.id = id;

    this.body = new CANNON.Body({
      mass: 0,
      material: new CANNON.Material({ friction: 0 }),
    });
    this.body.position.copy(position);
    this.body.quaternion.setFromEuler(rotation.x, rotation.y, rotation.z);

    this.meshGroup = new THREE.Group();
    this.meshGroup.position.copy(position);
    this.meshGroup.rotation.set(rotation.x, rotation.y, rotation.z);

    this.objInstructions = {};
    this.position = position;
    this.simpleObjs = [];
    this.rotation = rotation;
    this.game = game;

    this.buildFromInstructions();
  }

  async loadConstructData(id) {
    const isBrowser = typeof window !== "undefined";

    if (isBrowser) {
      if (!constructModules || Object.keys(constructModules).length === 0) {
        throw new Error("constructModules is empty — check the glob path in import.meta.glob()");
      }

      const key = Object.keys(constructModules).find((path) => path.endsWith(`/${id}.json`));

      if (!key) {
        console.log("Available constructs:", Object.keys(constructModules));
        throw new Error(`Construct "${id}.json" not found`);
      }

      return constructModules[key];
    } else {
      const { readFile } = await import("fs/promises");
      const fileContent = await readFile(`simulation/constructs/${id}.json`, "utf8");
      return JSON.parse(fileContent);
    }
  }

  async buildFromInstructions(id = this.id) {
    const data = await this.loadConstructData(id);
    let instKeys = Object.keys(data.instructions);

    // Create GameObjects from instructions
    for (let i = 0; i < instKeys.length; i++) {
      if (!data.instructions[i]) continue;
      let inst = data.instructions[i];

      let mesh = new THREE.Mesh(new THREE.BoxGeometry(inst.shape[0], inst.shape[1], inst.shape[2]), new THREE.MeshLambertMaterial({ color: 0x00cccc }));
      mesh.position.set(inst.position.x, inst.position.y, inst.position.z);
      this.meshGroup.add(mesh);

      let shape = new CANNON.Box(new CANNON.Vec3(inst.shape[0] / 2, inst.shape[1] / 2, inst.shape[2] / 2));
      this.body.addShape(shape, new CANNON.Vec3(inst.position.x, inst.position.y, inst.position.z));

      this.game.scene.add(this.meshGroup);
      this.game.world.addBody(this.body);

      this.simpleObjs[i] = {
        id: id + i,
        position: inst.position,
        rotation: inst.rotation,
        scale: shape.halfExtents,
        texture: inst.texture,
        hasModel: inst.hasModel,
      };
    }
  }

  update() {
    let recallRatio = 0.1;

    this.meshGroup.position.x += (this.position.x - this.meshGroup.position.x) * recallRatio;
    this.meshGroup.position.y += (this.position.y - this.meshGroup.position.y) * recallRatio;
    this.meshGroup.position.z += (this.position.z - this.meshGroup.position.z) * recallRatio;

    this.body.position.x += (this.position.x - this.body.position.x) * recallRatio;
    this.body.position.y += (this.position.y - this.body.position.y) * recallRatio;
    this.body.position.z += (this.position.z - this.body.position.z) * recallRatio;
  }

  // Returns an object containing only necessary data to send to clients
  compress() {
    return {
      id: this.id,
      objs: this.simpleObjs,
      position: this.position,
      rotation: this.rotation,
    };
  }

  getPosData() {
    return {
      id: this.id,
      position: this.position,
      rotation: this.rotation,
    };
  }

  receiveMovementFromServer(vector) {}

  resetMass() {}
}
