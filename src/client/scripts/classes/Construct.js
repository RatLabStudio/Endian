import * as THREE from "three";
import * as CANNON from "cannon-es";

import { GameObject } from "./GameObject.js";
import * as Settings from "../settings.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const loader = new THREE.TextureLoader();
const floorTex = loader.load("assets/textures/floor.png");
const wallTex = loader.load("assets/textures/wall.jpeg");
const outerTex = loader.load("assets/textures/outer.png");

const windowMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0,
});

function createWorldSpaceMaterial(texture, tileSize = 1.0) {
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

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTileSize = { value: tileSize };

    // Pass world position and world normal to the fragment shader
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `
        #include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        `,
      )
      .replace(
        "#include <worldpos_vertex>",
        `
        #include <worldpos_vertex>
        vec4 wsPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wsPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `,
      );

    // Replace standard UV texture sampling with triplanar world-space sampling
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `
        #include <common>
        uniform float uTileSize;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        `,
      )
      .replace(
        "#include <map_fragment>",
        `
        #ifdef USE_MAP
          vec3 blend = abs(normalize(vWorldNormal));
          blend = pow(blend, vec3(4.0)); // Sharpen blending between axes
          blend /= (blend.x + blend.y + blend.z);

          vec3 coord = vWorldPos / uTileSize;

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
  constructor(id, instructions, position, quaternion, game) {
    this.id = id; // This determines the model to use
    this.instructions = instructions;
    this.objs = [];
    this.position = position;
    this.quaternion = quaternion;
    this.game = game; // Contains scene and physics world
    this.meshScale = 20; // Overall model scale, hard-coded after testing

    let floorMaterial = createWorldSpaceMaterial(floorTex, 20);
    let wallMaterial = createWorldSpaceMaterial(wallTex, 30);
    let outerMaterial = createWorldSpaceMaterial(outerTex, 5);

    // Build objects from instructions
    for (let i = 0; i < this.instructions.length; i++) {
      let inst = this.instructions[i];

      let matToUse = outerMaterial;
      if (inst.texture == "floor") matToUse = floorMaterial;
      else if (inst.texture == "wall") matToUse = wallMaterial;
      else if (inst.texture == "window") continue;

      this.objs[i] = new GameObject(
        new THREE.BoxGeometry(inst.scale.x * 2, inst.scale.y * 2, inst.scale.z * 2),
        //new THREE.MeshLambertMaterial({ color: 0x00cccc, transparent: true, opacity: 0.0 }),
        matToUse,
        new CANNON.Body({
          mass: 0,
          shape: new CANNON.Box(new CANNON.Vec3(inst.scale.x, inst.scale.y, inst.scale.z)),
          material: new CANNON.Material({ friction: 0 }),
        }),
        this.game,
      );
      this.objs[i].setPosition(inst.position.x, inst.position.y, inst.position.z);
    }

    // Render the construct according to visibility setting
    if (Settings.settings.renderconstructs == 1) this.render(true);
    else this.render(false);
  }

  render(useModel) {
    // Renders the basic bounding shapes of the construct
    if (!useModel) {
      for (let i = 0; i < this.objs.length; i++) {
        this.objs[i].mesh.material.opacity = 1;
      }
      return;
    }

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
}
