import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GraphicsQuality, MapConfig, TimeOfDay } from '../types/game';

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly sunLight: THREE.DirectionalLight;
  readonly fillLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly ambientLight: THREE.AmbientLight;

  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private usePostProcessing = true;
  private skyMesh: THREE.Mesh | null = null;
  private skyTimeUniform = { value: 0 };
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
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c2d3d9');
    this.scene.fog = new THREE.FogExp2('#c2d3d9', 0.0028);

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 2400);

    // Rich balanced outdoor lighting (sunlit key + cool sky bounce + soft ambient so shadows stay readable)
    this.ambientLight = new THREE.AmbientLight('#b5c4b8', 0.62);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#c4dcf0', '#6d7a52', 1.18);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4de', 2.65);
    this.sunLight.position.set(110, 145, 85);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 380;
    const d = 82;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.shadowTarget);
    this.sunLight.target = this.shadowTarget;

    // Gentle cool rim/fill light from opposite side to prevent pitch-black backlit silhouettes
    this.fillLight = new THREE.DirectionalLight('#9cbbe0', 0.55);
    this.fillLight.position.set(-90, 60, -80);
    this.scene.add(this.fillLight);

    // Subtle bloom post-processing (sun glint, scope glare, muzzle flash, waterfall mist)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.45, 0.86);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  };

  applyGraphics(quality: GraphicsQuality, shadowsEnabled: boolean): void {
    this.shadowsEnabled = shadowsEnabled;
    this.renderer.shadowMap.enabled = shadowsEnabled;
    this.sunLight.castShadow = shadowsEnabled;
    const dpr = window.devicePixelRatio || 1;
    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.usePostProcessing = false;
    } else if (quality === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.usePostProcessing = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.usePostProcessing = true;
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
    let sunIntensity = Math.max(2.35, map.sunIntensity * 1.08);
    let sunColor = new THREE.Color(map.sunColor);
    let hemiIntensity = 1.18;
    let ambIntensity = 0.62;
    let fillIntensity = 0.55;
    let exposure = 1.12;
    let cloudDensity = 0.46;
    let sunDir = new THREE.Vector3(110, 130, 80);

    if (timeOfDay === 'dusk') {
      skyTop.set('#31446b');
      skyHorizon.set('#d98d62');
      fogColor.set('#947b6e');
      fogDensity = map.fogDensity * 1.15;
      sunColor.set('#ffbe82');
      sunIntensity = 1.95;
      hemiIntensity = 0.78;
      ambIntensity = 0.45;
      fillIntensity = 0.42;
      exposure = 1.06;
      cloudDensity = 0.58;
      sunDir.set(-140, 42, 105);
    } else if (timeOfDay === 'overcast') {
      skyTop.set('#849099');
      skyHorizon.set('#e2dfd2');
      fogColor.set('#cccac0');
      fogDensity = map.fogDensity * 1.25;
      sunColor.set('#fff7e8');
      sunIntensity = 1.65;
      hemiIntensity = 1.32;
      ambIntensity = 0.72;
      fillIntensity = 0.6;
      exposure = 1.08;
      cloudDensity = 0.78;
      sunDir.set(60, 180, -40);
    } else if (timeOfDay === 'night') {
      skyTop.set('#0a1424');
      skyHorizon.set('#22334a');
      fogColor.set('#162334');
      fogDensity = map.fogDensity * 1.45;
      sunColor.set('#9ab8de');
      sunIntensity = 0.75;
      hemiIntensity = 0.36;
      ambIntensity = 0.24;
      fillIntensity = 0.2;
      exposure = 0.92;
      cloudDensity = 0.38;
      sunDir.set(-80, 130, -90);
    }

    if (nvg) {
      skyTop.set('#0a2412');
      skyHorizon.set('#2d6338');
      fogColor.set('#1c4224');
      fogDensity = Math.max(0.0014, map.fogDensity * 0.65);
      sunColor.set('#b2ffc4');
      sunIntensity = Math.max(sunIntensity, 2.2);
      hemiIntensity = 1.48;
      ambIntensity = 1.05;
      fillIntensity = 0.5;
      exposure = 1.46;
    }

    this.scene.background = fogColor.clone();
    this.scene.fog = new THREE.FogExp2(fogColor.getHex(), fogDensity);
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = sunIntensity;
    this.sunLight.position.copy(this.shadowTarget.position).add(sunDir);
    this.sunLight.castShadow = this.shadowsEnabled && (timeOfDay !== 'night' || nvg);
    this.hemiLight.intensity = hemiIntensity;
    this.hemiLight.color.copy(skyTop).lerp(new THREE.Color('#ffffff'), 0.45);
    this.hemiLight.groundColor.set(nvg ? '#2a4a2e' : map.id === 'snow_mountains' ? '#9aa8b8' : '#738254');
    this.ambientLight.intensity = ambIntensity;
    this.ambientLight.color.set(nvg ? '#85ff9f' : '#d2dcd0');
    this.fillLight.intensity = fillIntensity;
    this.renderer.toneMappingExposure = exposure;

    this.updateSkyDome(skyTop, skyHorizon, sunDir.clone().normalize(), sunColor, cloudDensity);
  }

  setNvg(active: boolean): void {
    if (this.nvgActive === active || !this.currentMap) return;
    this.applyAtmosphere(this.currentMap, this.currentTime, active);
  }

  updateAtmosphereTime(elapsedSec: number): void {
    this.skyTimeUniform.value = elapsedSec;
  }

  updateShadowFocus(x: number, y: number, z: number): void {
    const snappedX = Math.round(x / 4) * 4;
    const snappedZ = Math.round(z / 4) * 4;
    const offset = new THREE.Vector3().subVectors(this.sunLight.position, this.shadowTarget.position);
    this.shadowTarget.position.set(snappedX, y, snappedZ);
    this.sunLight.position.set(snappedX + offset.x, y + offset.y, snappedZ + offset.z);
  }

  private updateSkyDome(
    top: THREE.Color,
    horizon: THREE.Color,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    cloudDensity: number
  ): void {
    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      (this.skyMesh.material as THREE.ShaderMaterial).dispose();
      this.skyMesh.geometry.dispose();
    }
    const geo = new THREE.SphereGeometry(2000, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: top },
        uHorizon: { value: horizon },
        uSunDir: { value: sunDir },
        uSunColor: { value: sunColor },
        uCloudDensity: { value: cloudDensity },
        uTime: this.skyTimeUniform
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uCloudDensity;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbmCloud(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += vnoise(p) * a;
            p *= 2.04;
            a *= 0.5;
          }
          return s;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.52));

          // Sun Mie halo & bright crisp solar disc
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 12.0) * 0.28;
          col += uSunColor * pow(sunDot, 180.0) * 0.72;
          col += uSunColor * smoothstep(0.9988, 0.9996, sunDot) * 1.15;

          // Drifting volumetric cloud deck
          if (dir.y > 0.02) {
            vec2 uv = dir.xz / (dir.y + 0.18) * 1.15 + vec2(uTime * 0.008, uTime * 0.004);
            float n = fbmCloud(uv);
            float cloud = smoothstep(0.84 - uCloudDensity * 0.45, 0.96, n) * smoothstep(0.02, 0.22, dir.y);
            vec3 cloudCol = mix(uHorizon * 1.06, vec3(0.98, 0.98, 0.95) + uSunColor * 0.18, 0.65 + sunDot * 0.3);
            col = mix(col, cloudCol, cloud * 0.78);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyMesh);
  }

  render(): void {
    if (this.usePostProcessing) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
