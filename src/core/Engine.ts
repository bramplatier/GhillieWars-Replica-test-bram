import * as THREE from 'three';
import type { GraphicsQuality, MapConfig, TimeOfDay } from '../types/game';

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly ambientLight: THREE.AmbientLight;
  private skyMesh: THREE.Mesh | null = null;
  private currentMap: MapConfig | null = null;
  private currentTime: TimeOfDay = 'day';
  private nvgActive = false;
  private shadowsEnabled = true;
  private shadowTarget = new THREE.Object3D();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#b8c7c7');
    this.scene.fog = new THREE.FogExp2('#b8c7c7', 0.0028);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 2400);

    this.ambientLight = new THREE.AmbientLight('#9fb0a4', 0.45);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#a6c2de', '#545b3e', 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff1d6', 2.4);
    this.sunLight.position.set(120, 180, 90);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 420;
    const d = 95;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.shadowTarget);
    this.sunLight.target = this.shadowTarget;

    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  applyGraphics(quality: GraphicsQuality, shadowsEnabled: boolean): void {
    this.shadowsEnabled = shadowsEnabled;
    this.renderer.shadowMap.enabled = shadowsEnabled;
    this.sunLight.castShadow = shadowsEnabled;
    const dpr = window.devicePixelRatio || 1;
    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.sunLight.shadow.mapSize.set(1024, 1024);
    } else if (quality === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.sunLight.shadow.mapSize.set(2048, 2048);
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.sunLight.shadow.mapSize.set(2048, 2048);
    }
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
  }

  applyAtmosphere(map: MapConfig, timeOfDay: TimeOfDay, nvg: boolean): void {
    this.currentMap = map;
    this.currentTime = timeOfDay;
    this.nvgActive = nvg;

    let skyTop = new THREE.Color(map.skyTop);
    let skyHorizon = new THREE.Color(map.skyHorizon);
    let fogColor = new THREE.Color(map.fogColor);
    let fogDensity = map.fogDensity;
    let sunIntensity = map.sunIntensity;
    let sunColor = new THREE.Color(map.sunColor);
    let hemiIntensity = 0.85;
    let ambIntensity = 0.45;
    let exposure = 1.04;
    let sunDir = new THREE.Vector3(110, 155, 85);

    if (timeOfDay === 'dusk') {
      skyTop.set('#2c3c5c');
      skyHorizon.set('#c47d58');
      fogColor.set('#7a655e');
      fogDensity = map.fogDensity * 1.25;
      sunColor.set('#ffb478');
      sunIntensity = 1.55;
      hemiIntensity = 0.52;
      ambIntensity = 0.34;
      exposure = 0.96;
      sunDir.set(-140, 42, 110);
    } else if (timeOfDay === 'overcast') {
      skyTop.set('#7c868e');
      skyHorizon.set('#d8d5c9');
      fogColor.set('#c2c0b5');
      fogDensity = map.fogDensity * 1.3;
      sunColor.set('#f4eee2');
      sunIntensity = 1.35;
      hemiIntensity = 1.05;
      ambIntensity = 0.62;
      exposure = 1.0;
      sunDir.set(60, 180, -40);
    } else if (timeOfDay === 'night') {
      skyTop.set('#08101c');
      skyHorizon.set('#1a2738');
      fogColor.set('#121c29');
      fogDensity = map.fogDensity * 1.55;
      sunColor.set('#8ca6c9');
      sunIntensity = 0.55;
      hemiIntensity = 0.25;
      ambIntensity = 0.16;
      exposure = 0.85;
      sunDir.set(-80, 130, -90);
    }

    if (nvg) {
      skyTop.set('#0a1f10');
      skyHorizon.set('#295834');
      fogColor.set('#183a20');
      fogDensity = Math.max(0.0014, map.fogDensity * 0.7);
      sunColor.set('#a8ffbe');
      sunIntensity = Math.max(sunIntensity, 1.9);
      hemiIntensity = 1.35;
      ambIntensity = 0.95;
      exposure = 1.48;
    }

    this.scene.background = fogColor.clone();
    this.scene.fog = new THREE.FogExp2(fogColor.getHex(), fogDensity);
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = sunIntensity;
    this.sunLight.position.copy(this.shadowTarget.position).add(sunDir);
    this.sunLight.castShadow = this.shadowsEnabled && (timeOfDay !== 'night' || nvg);
    this.hemiLight.intensity = hemiIntensity;
    this.hemiLight.color.copy(skyTop).lerp(new THREE.Color('#ffffff'), 0.35);
    this.ambientLight.intensity = ambIntensity;
    this.ambientLight.color.set(nvg ? '#85ff9f' : map.ambientColor);
    this.renderer.toneMappingExposure = exposure;

    this.updateSkyDome(skyTop, skyHorizon);
  }

  setNvg(active: boolean): void {
    if (this.nvgActive === active || !this.currentMap) return;
    this.applyAtmosphere(this.currentMap, this.currentTime, active);
  }

  updateShadowFocus(x: number, y: number, z: number): void {
    const snappedX = Math.round(x / 4) * 4;
    const snappedZ = Math.round(z / 4) * 4;
    const offset = new THREE.Vector3().subVectors(this.sunLight.position, this.shadowTarget.position);
    this.shadowTarget.position.set(snappedX, y, snappedZ);
    this.sunLight.position.set(snappedX + offset.x, y + offset.y, snappedZ + offset.z);
  }

  private updateSkyDome(top: THREE.Color, horizon: THREE.Color): void {
    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      (this.skyMesh.material as THREE.ShaderMaterial).dispose();
      this.skyMesh.geometry.dispose();
    }
    const geo = new THREE.SphereGeometry(2000, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: top },
        uHorizon: { value: horizon }
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyMesh);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
