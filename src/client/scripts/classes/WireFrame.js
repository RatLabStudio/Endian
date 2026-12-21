import * as THREE from "three";
import * as Lighting from "./Lighting.js";

export class WireFrame {
  constructor(id, group, size, position, rotation, game) {
    this.id = id;
    this.size = size;
    this.position = position;
    this.rotation = rotation;
    this.game = game;
    this.color = 0x39ff14;
    this.light = new THREE.PointLight(this.color, 1, 0, 2);
    this.tGroup = new THREE.Group();
    this.game.scene.add(this.tGroup);
    this.tGroup.position.copy(position);
    this.markers = [];

    let tm = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial());
    tm.position.set(0, 0, 0);
    //this.tGroup.add(tm);

    this.createFromGroup(group);
  }

  createFromGroup(group) {
    //this.tGroup.clear();

    const particleWireframe = createParticleWireframe(group, {
      color: 0x39ff14,
      pointSize: this.size,
      glowIntensity: 0.1, // Higher values pop nicely with post-processing bloom
      edgeDensity: 3,
    });

    particleWireframe.scale.setScalar(this.size);
    particleWireframe.position.set(0, 0, 0);
    this.tGroup.add(particleWireframe);
    //this.tGroup.add(this.light);
    this.light.position.copy(this.tGroup.position);
    new Lighting.Light(this.light);
  }

  displayMarker(id, position) {
    let tempGroup = new THREE.Group();
    let box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshNormalMaterial());
    //box.position.copy(position);
    tempGroup.add(box);
    this.markers[id] = createParticleWireframe(tempGroup, {
      color: 0xF27D67,
      pointSize: this.size * 2,
      glowIntensity: 0.25, // Higher values pop nicely with post-processing bloom
      edgeDensity: 3,
    });
    this.markers[id].scale.setScalar(this.size);
    //this.markers[id].position.set(this.position.x + position.x, this.position.y + position.y, this.position.z + position.z);
    //console.log(this.position)
    this.markers[id].position.set((this.position.x + position.x) * this.size , (this.position.y + position.y) * this.size, (this.position.z + position.z) * this.size);
    
    this.tGroup.add(this.markers[id]);
  }
}

/**
 * Converts a THREE.Group into a single scalable, glowing, rotatable particle wireframe.
 * @param {THREE.Group} sourceGroup - The original group.
 * @param {Object} options - Customization options.
 * @returns {THREE.Points} A particle system with .setColor(), .setGlow(), and .update() helpers.
 */
function createParticleWireframe(sourceGroup, options = {}) {
  const {
    color = 0x00d2ff,
    pointSize = 3.0, // Base size of particles
    glowIntensity = 1.5, // 1.0 = normal, > 1.0 = brighter core/bloom
    scaleWithDistance = true, // True = perspective sizing, False = constant screen pixels
    edgeDensity = 2, // 0 = vertices only. > 0 adds interpolated points along edges
    thresholdAngle = 15, // Degrees. Higher = fewer internal coplanar lines
  } = options;

  sourceGroup.updateMatrixWorld(true);
  const inverseGroupMatrix = new THREE.Matrix4().copy(sourceGroup.matrixWorld).invert();
  const tempMatrix = new THREE.Matrix4();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vTemp = new THREE.Vector3();

  const positions = [];

  sourceGroup.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;

    tempMatrix.multiplyMatrices(inverseGroupMatrix, child.matrixWorld);

    if (edgeDensity > 0) {
      const edges = new THREE.EdgesGeometry(child.geometry, thresholdAngle);
      const posAttr = edges.attributes.position;

      for (let i = 0; i < posAttr.count; i += 2) {
        vA.fromBufferAttribute(posAttr, i).applyMatrix4(tempMatrix);
        vB.fromBufferAttribute(posAttr, i + 1).applyMatrix4(tempMatrix);

        const distance = vA.distanceTo(vB);
        const steps = Math.max(1, Math.floor(distance * edgeDensity));

        for (let s = 0; s <= steps; s++) {
          vTemp.lerpVectors(vA, vB, s / steps);
          positions.push(vTemp.x, vTemp.y, vTemp.z);
        }
      }
      edges.dispose();
    } else {
      const posAttr = child.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        vA.fromBufferAttribute(posAttr, i).applyMatrix4(tempMatrix);
        positions.push(vA.x, vA.y, vA.z);
      }
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uGlowIntensity: { value: glowIntensity },
      uSize: { value: pointSize },
      uScaleWithDistance: { value: scaleWithDistance ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uSize;
      uniform float uScaleWithDistance;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        if (uScaleWithDistance > 0.5) {
          gl_PointSize = uSize * (300.0 / -mvPosition.z);
        } else {
          gl_PointSize = uSize;
        }
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGlowIntensity;

      void main() {
        // Center coordinates from -1.0 to 1.0
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r = dot(cxy, cxy);
        if (r > 1.0) discard;

        // Soft glowing halo + brighter center core
        float halo = pow(1.0 - r, 2.0);
        float core = smoothstep(0.25, 0.0, r) * 0.5;
        float intensity = (halo + core) * uGlowIntensity;

        gl_FragColor = vec4(uColor * intensity, halo);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);

  // Match the original group's transform
  points.position.copy(sourceGroup.position);
  points.rotation.copy(sourceGroup.rotation);
  points.scale.copy(sourceGroup.scale);

  // Helper to change glow color dynamically (accepts hex, CSS string, or THREE.Color)
  points.setColor = (newColor) => {
    material.uniforms.uColor.value.set(newColor);
  };

  // Helper to adjust glow brightness dynamically
  points.setGlow = (newIntensity) => {
    material.uniforms.uGlowIntensity.value = newIntensity;
  };

  // Optional helper for easy rotation in your animate loop
  points.update = (deltaTime, speedX = 0, speedY = 0.5, speedZ = 0) => {
    points.rotation.x += speedX * deltaTime;
    points.rotation.y += speedY * deltaTime;
    points.rotation.z += speedZ * deltaTime;
  };

  return points;
}
