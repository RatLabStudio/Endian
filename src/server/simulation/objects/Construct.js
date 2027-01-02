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

    this.bounds = null;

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

    this.bounds = data.bounds;
  }

  getBodiesInside() {
    let world = this.game.world;
    let targetBody = this.body;
    if (!targetBody.shapes || targetBody.shapes.length === 0) {
      return [];
    }

    // 1. Compute targetBody's local AABB once
    const localAABB = new CANNON.AABB();
    const shapeAABB = new CANNON.AABB();
    let initialized = false;

    for (let i = 0; i < targetBody.shapes.length; i++) {
      const shape = targetBody.shapes[i];
      const offset = targetBody.shapeOffsets[i] || new CANNON.Vec3();
      const orientation = targetBody.shapeOrientations[i] || new CANNON.Quaternion();

      shape.calculateWorldAABB(offset, orientation, shapeAABB.lowerBound, shapeAABB.upperBound);

      if (!initialized) {
        localAABB.copy(shapeAABB);
        initialized = true;
      } else {
        localAABB.extend(shapeAABB);
      }
    }

    // 2. Test every other body's position against the local AABB
    const bodiesInside = [];
    const localPoint = new CANNON.Vec3(); // Reused to avoid garbage collection

    for (let i = 0; i < world.bodies.length; i++) {
      const otherBody = world.bodies[i];

      // Skip the target body itself
      if (otherBody === targetBody) continue;

      // Transform the other body's world position into targetBody's local space
      targetBody.pointToLocalFrame(otherBody.position, localPoint);

      const isInside =
        localPoint.x >= localAABB.lowerBound.x &&
        localPoint.x <= localAABB.upperBound.x &&
        localPoint.y >= localAABB.lowerBound.y &&
        localPoint.y <= localAABB.upperBound.y &&
        localPoint.z >= localAABB.lowerBound.z &&
        localPoint.z <= localAABB.upperBound.z;

      if (isInside) {
        bodiesInside.push(otherBody);
      }
    }

    return bodiesInside;
  }

  update() {
    let recallRatio = 0.1;

    let delta = {
      x: this.position.x - this.body.position.x,
      y: this.position.y - this.body.position.y,
      z: this.position.z - this.body.position.z,
    };

    this.meshGroup.position.x += (this.position.x - this.meshGroup.position.x) * recallRatio;
    this.meshGroup.position.y += (this.position.y - this.meshGroup.position.y) * recallRatio;
    this.meshGroup.position.z += (this.position.z - this.meshGroup.position.z) * recallRatio;

    /*this.meshGroup.rotation.x += (this.rotation.x - this.meshGroup.rotation.x) * recallRatio;
    this.meshGroup.rotation.y += (this.rotation.y - this.meshGroup.rotation.y) * recallRatio;
    this.meshGroup.rotation.z += (this.rotation.z - this.meshGroup.rotation.z) * recallRatio;*/
    //this.meshGroup.rotation.set(this.rotation.x, this.rotation.y, this.rotation.z);

    this.body.position.x += (this.position.x - this.body.position.x) * recallRatio;
    this.body.position.y += (this.position.y - this.body.position.y) * recallRatio;
    this.body.position.z += (this.position.z - this.body.position.z) * recallRatio;

    /*let eu = new CANNON.Vec3();
    this.body.quaternion.toEuler(eu);
    this.body.quaternion.setFromEuler(
      eu.x + (this.rotation.x - eu.x) * recallRatio,
      eu.y + (this.rotation.y - eu.y) * recallRatio,
      eu.z + (this.rotation.z - eu.z) * recallRatio,
    );*/

    //this.body.quaternion.setFromEuler(this.rotation.x, this.rotation.y, this.rotation.z);

    // Move objects within construct
    let bodiesInBounds = this.getBodiesInside();

    for (let i = 0; i < bodiesInBounds.length; i++) {
      bodiesInBounds[i].position.x += delta.x * recallRatio;
      bodiesInBounds[i].position.y += delta.y * recallRatio;
      bodiesInBounds[i].position.z += delta.z * recallRatio;
    }
  }

  // Returns an object containing only necessary data to send to clients
  compress() {
    return {
      id: this.id,
      objs: this.simpleObjs,
      position: this.position,
      rotation: this.rotation,
      bounds: this.bounds,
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
