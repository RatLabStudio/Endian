import * as THREE from "three";
import * as CANNON from "cannon-es";

import { GameObject } from "./GameObject.js";
import * as Settings from "../settings.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { WireFrame } from "./WireFrame.js";
import * as Lighting from "./Lighting.js";

const loader = new THREE.TextureLoader();
const floorTex = loader.load("assets/textures/floor.png");
const wallTex = loader.load("assets/textures/wall.jpeg");
const outerTex = loader.load("assets/textures/outer.png");

const windowMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0,
});

// Creates a material with a repeating texture locked to the Construct's local space
function createConstructSpaceMaterial(texture, tileSize = 1.0) {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;

  // Pixel art crispness settings
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.7,
    metalness: 0.1,
  });

  // Shared uniform updated by the Construct in update()
  const invMatrix = new THREE.Matrix4();
  material.userData.uConstructInvMatrix = { value: invMatrix };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTileSize = { value: tileSize };
    shader.uniforms.uConstructInvMatrix = material.userData.uConstructInvMatrix;

    // Pass Construct-local position and normal to the fragment shader
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `
        #include <common>
        uniform mat4 uConstructInvMatrix;
        varying vec3 vLocalPos;
        varying vec3 vLocalNormal;
        `,
      )
      .replace(
        "#include <worldpos_vertex>",
        `
        #include <worldpos_vertex>
        vec4 wsPos = modelMatrix * vec4(transformed, 1.0);
        vec3 wsNormal = mat3(modelMatrix) * objectNormal;

        // Convert world pos/normal into the Construct's local space
        vLocalPos = (uConstructInvMatrix * wsPos).xyz;
        vLocalNormal = normalize(mat3(uConstructInvMatrix) * wsNormal);
        `,
      );

    // Replace standard UV texture sampling with triplanar Construct-space sampling
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `
        #include <common>
        uniform float uTileSize;
        varying vec3 vLocalPos;
        varying vec3 vLocalNormal;
        `,
      )
      .replace(
        "#include <map_fragment>",
        `
        #ifdef USE_MAP
          vec3 blend = abs(normalize(vLocalNormal));
          blend = pow(blend, vec3(4.0)); // Sharpen blending between axes
          blend /= (blend.x + blend.y + blend.z);

          vec3 coord = vLocalPos / uTileSize;

          vec4 xProj = texture2D(map, coord.zy);
          vec4 yProj = texture2D(map, coord.xz);
          vec4 zProj = texture2D(map, coord.xy);

          vec4 sampledDiffuseColor = xProj * blend.x + yProj * blend.y + zProj * blend.z;
          diffuseColor *= sampledDiffuseColor;
        #endif
        `,
      );
  };

  return material;
}

export class Construct {
  constructor(conData, game) {
    this.id = conData.id; // This determines the model to use
    this.instructions = conData.objs;

    this.position = conData.position;
    this.rotation = conData.rotation;

    this.meshGroup = new THREE.Group();
    this.meshGroup.position.copy(this.position);
    this.meshGroup.rotation.set(this.rotation.x, this.rotation.y, this.rotation.z);

    this.lightGroup = new THREE.Group();
    this.lightGroup.position.copy(this.position);
    this.lightGroup.rotation.set(this.rotation.x, this.rotation.y, this.rotation.z);

    this.guiLightGroup = new THREE.Group();
    this.guiLightGroup.position.copy(this.position);
    this.guiLightGroup.rotation.set(this.rotation.x, this.rotation.y, this.rotation.z);

    this.body = new CANNON.Body({
      mass: 0,
      material: new CANNON.Material({ friction: 0 }),
    });
    this.body.position.copy(this.position);
    this.body.quaternion.setFromEuler(this.rotation.x, this.rotation.y, this.rotation.z);

    this.game = game; // Contains scene and physics world
    this.meshScale = 20; // Overall model scale, hard-coded after testing

    this.bounds = {
      x: [conData.bounds["-x"], conData.bounds["x"]],
      y: [conData.bounds["-y"], conData.bounds["y"]],
      z: [conData.bounds["-z"], conData.bounds["z"]]
    };

    let floorMaterial = createConstructSpaceMaterial(floorTex, 20);
    let wallMaterial = createConstructSpaceMaterial(wallTex, 30);
    let outerMaterial = createConstructSpaceMaterial(outerTex, 5);
    let lightMaterial = new THREE.MeshBasicMaterial({ color: 0x555555 });

    // Store materials and reusable matrix for updating local texture coordinates
    this.texturedMaterials = [floorMaterial, wallMaterial, outerMaterial];
    this._invMatrix = new THREE.Matrix4();

    // Build objects from instructions
    for (let i = 0; i < this.instructions.length; i++) {
      if (!this.instructions[i]) continue;
      let inst = this.instructions[i];

      let matToUse = outerMaterial;
      if (inst.texture == "floor") matToUse = floorMaterial;
      else if (inst.texture == "wall") matToUse = wallMaterial;
      else if (inst.texture == "window") continue;
      else if (inst.texture == "light") {
        matToUse = lightMaterial;
        let l = new THREE.PointLight(0xffffe0, 16, 0, 2.5);
        l.position.set(inst.position.x, inst.position.y - 0.5, inst.position.z);
        this.lightGroup.add(l);
        let gL = l.clone();
        this.guiLightGroup.add(gL);
        /*let m = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
        m.position.copy(l.position);
        this.lightGroup.add(m);*/
      } else matToUse = outerMaterial;

      let mesh = new THREE.Mesh(
        new THREE.BoxGeometry(inst.scale.x * 2, inst.scale.y * 2, inst.scale.z * 2),
        matToUse,
      );
      mesh.position.copy(inst.position);
      mesh.rotation.set(inst.rotation.x, inst.rotation.y, inst.rotation.z);
      this.meshGroup.add(mesh);

      let shape = new CANNON.Box(new CANNON.Vec3(inst.scale.x, inst.scale.y, inst.scale.z));
      this.body.addShape(
        shape,
        new CANNON.Vec3(inst.position.x, inst.position.y, inst.position.z),
        new CANNON.Quaternion().setFromEuler(inst.rotation.x, inst.rotation.y, inst.rotation.z),
      );
    }

    this.game.scene.add(this.meshGroup);
    this.game.scene.add(this.lightGroup);
    Lighting.guiLightGroup.add(this.guiLightGroup);
    this.game.world.addBody(this.body);

    // Initialize the inverse matrix so textures align immediately on spawn
    this.meshGroup.updateMatrixWorld();
    this._invMatrix.copy(this.meshGroup.matrixWorld).invert();
    for (let mat of this.texturedMaterials) {
      mat.userData.uConstructInvMatrix.value.copy(this._invMatrix);
    }

    let wf = new WireFrame(
      "0",
      this.meshGroup,
      0.04,
      new THREE.Vector3(0, -1.5, -20),
      new THREE.Vector3(0, 0, 0),
      this.game,
    );
    wf.displayMarker("m0", new THREE.Vector3(-8.5, -1, 23));

    // Render the construct according to visibility setting
    if (Settings.settings.renderconstructs == 1 && this.instructions.hasModel) this.render(true);
    else this.render(false);
  }

  render(useModel) {
    // Renders the basic bounding shapes of the construct
    if (!useModel) return;

    // Renders the 3D facade for the construct
    this.mesh = null;
    const loader = new GLTFLoader();
    loader.load(
      `../../assets/model/constructs/${this.id}.gltf`,
      (gltfScene) => {
        this.mesh = gltfScene.scene;
        this.mesh.receiveShadow = true;
        this.mesh.castShadow = true;
        this.mesh.scale.set(this.meshScale, this.meshScale, this.meshScale);

        this.mesh.position.set(this.position.x, this.position.y + 1.25, this.position.z);

        if (this.game) this.game.scene.add(this.mesh);
      },
      undefined,
      (error) => {
        // Revert to basic rendering if model doesn't work
        console.log(error);
        this.render(false);
      },
    );
  }

  update() {
    let recallRatio = 0.1;

    this.meshGroup.position.x += (this.position.x - this.meshGroup.position.x) * recallRatio;
    this.meshGroup.position.y += (this.position.y - this.meshGroup.position.y) * recallRatio;
    this.meshGroup.position.z += (this.position.z - this.meshGroup.position.z) * recallRatio;

    this.body.position.x += (this.position.x - this.body.position.x) * recallRatio;
    this.body.position.y += (this.position.y - this.body.position.y) * recallRatio;
    this.body.position.z += (this.position.z - this.body.position.z) * recallRatio;

    /*this.meshGroup.rotation.copy(this.rotation);
    this.body.quaternion.setFromEuler(this.rotation.x, this.rotation.y, this.rotation.z);*/

    // Keep textures locked to the Construct's position and rotation
    this.meshGroup.updateMatrixWorld();
    this._invMatrix.copy(this.meshGroup.matrixWorld).invert();
    for (let mat of this.texturedMaterials) {
      mat.userData.uConstructInvMatrix.value.copy(this._invMatrix);
    }
  }
}