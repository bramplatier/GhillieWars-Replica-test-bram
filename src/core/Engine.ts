import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GraphicsQuality, MapConfig, TimeOfDay, WeatherType } from '../types/game';

export interface HeightFogUniforms {
  uFogHeight: { value: number };
  uFogFalloff: { value: number };
  uFogStrength: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunScatter: { value: THREE.Color };
}

/**
 * Patches any MeshStandardMaterial with subtle valley height-fog mist and warm
 * sun aerial in-scattering toward the horizon/sun direction.
 */
export function injectVolumetricHeightFog(
  mat: THREE.MeshStandardMaterial,
  uniforms: HeightFogUniforms,
  cacheKey = 'ghillie_vol_fog'
): void {
  const prev = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => `${cacheKey}_vfog`;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uFogHeight = uniforms.uFogHeight;
    shader.uniforms.uFogFalloff = uniforms.uFogFalloff;
    shader.uniforms.uFogStrength = uniforms.uFogStrength;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunScatter = uniforms.uSunScatter;

    if (!shader.vertexShader.includes('varying vec3 vVfWorldPos;')) {
      shader.vertexShader =
        `varying vec3 vVfWorldPos;\n` +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 vfWp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            vfWp = instanceMatrix * vfWp;
          #endif
          vfWp = modelMatrix * vfWp;
          vVfWorldPos = vfWp.xyz;`
        );
    }

    shader.fragmentShader =
      `uniform float uFogHeight;\nuniform float uFogFalloff;\nuniform float uFogStrength;\nuniform vec3 uSunDir;\nuniform vec3 uSunScatter;\nvarying vec3 vVfWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          float vfDist = length(cameraPosition - vVfWorldPos);
          float vfHeight = clamp(exp(-(vVfWorldPos.y - uFogHeight) * uFogFalloff), 0.0, 1.0);
          float vfMist = (1.0 - exp(-vfDist * fogDensity * 1.15)) * vfHeight * uFogStrength;
          vec3 vfViewDir = normalize(vVfWorldPos - cameraPosition);
          float vfSunAmt = pow(max(dot(vfViewDir, normalize(uSunDir)), 0.0), 6.0);
          vec3 vfCol = mix(fogColor, uSunScatter, vfSunAmt * 0.55);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vfCol, clamp(vfMist, 0.0, 0.92));
        #endif`
      );
  };
}

const SunShaftsShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.72) },
    uIntensity: { value: 0.0 },
    uSunColor: { value: new THREE.Color('#ffe8bc') }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreenPos;
    uniform float uIntensity;
    uniform vec3 uSunColor;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uIntensity <= 0.002) {
        gl_FragColor = base;
        return;
      }
      vec2 delta = (vUv - uSunScreenPos) * (0.82 / 10.0);
      vec2 coord = vUv;
      float illum = 0.0;
      float weight = 1.0;
      for (int i = 0; i < 10; i++) {
        coord -= delta;
        vec2 c = clamp(coord, vec2(0.0), vec2(1.0));
        vec3 s = texture2D(tDiffuse, c).rgb;
        float luma = dot(s, vec3(0.2126, 0.7152, 0.0722));
        float bright = smoothstep(0.62, 1.15, luma);
        illum += bright * weight;
        weight *= 0.86;
      }
      vec3 rays = uSunColor * (illum / 10.0) * uIntensity;
      gl_FragColor = vec4(base.rgb + rays, base.a);
    }
  `
};

const FilmicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.08 },
    uVignette: { value: 0.22 },
    uTint: { value: new THREE.Color('#fffdf8') }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform vec3 uTint;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb * uTint;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      vec2 p = vUv - 0.5;
      float vig = 1.0 - dot(p, p) * uVignette * 2.2;
      col *= clamp(vig, 0.65, 1.0);
      gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
    }
  `
};

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly sunLight: THREE.DirectionalLight;
  readonly fillLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly ambientLight: THREE.AmbientLight;
  readonly sunDirection = new THREE.Vector3(0.55, 0.62, 0.45).normalize();
  readonly heightFogUniforms: HeightFogUniforms;

  private readonly pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private sky: Sky;
  private cloudDome: THREE.Mesh;
  private cloudTimeUniform = { value: 0 };
  private cloudDensityUniform = { value: 0.48 };
  private cloudColorUniform = { value: new THREE.Color('#f7f6f0') };
  private cloudShadowUniform = { value: new THREE.Color('#9db0c2') };

  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private sunShaftsPass: ShaderPass;
  private gradePass: ShaderPass;
  private smaaPass: SMAAPass;
  private usePostProcessing = true;
  private currentQuality: GraphicsQuality = 'balanced';
  private baseShaftIntensity = 0.24;
  private readonly tmpSunWorld = new THREE.Vector3();
  private readonly tmpCamDir = new THREE.Vector3();
  private currentMap: MapConfig | null = null;
  private currentTime: TimeOfDay = 'day';
  private currentWeather: WeatherType = 'clear';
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
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c2d3d9');
    this.scene.fog = new THREE.FogExp2('#c2d3d9', 0.0032);

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 2600);

    this.heightFogUniforms = {
      uFogHeight: { value: 4.5 },
      uFogFalloff: { value: 0.065 },
      uFogStrength: { value: 0.82 },
      uSunDir: { value: this.sunDirection.clone() },
      uSunScatter: { value: new THREE.Color('#ffe8bc') }
    };

    // Physically-based Preetham-Mie Sky + PMREM Image-Based Lighting
    this.sky = new Sky();
    this.sky.scale.setScalar(2200);
    this.scene.add(this.sky);
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    // Soft animated volumetric cloud layer above horizon
    this.cloudDome = this.createCloudDome();
    this.scene.add(this.cloudDome);

    // Balanced outdoor lighting rig
    this.ambientLight = new THREE.AmbientLight('#b8c7ba', 0.42);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#c8e0f4', '#6d7a52', 1.12);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4de', 2.85);
    this.sunLight.position.set(110, 145, 85);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 420;
    const d = 96;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0012;
    this.sunLight.shadow.normalBias = 0.085;
    this.scene.add(this.sunLight);
    this.scene.add(this.shadowTarget);
    this.sunLight.target = this.shadowTarget;

    // Gentle cool sky bounce fill from opposite azimuth
    this.fillLight = new THREE.DirectionalLight('#9cbce0', 0.58);
    this.fillLight.position.set(-90, 62, -85);
    this.scene.add(this.fillLight);

    // High-craft post-processing: Render -> Subtle Bloom -> Volumetric Sun Shafts -> Filmic Grade -> SMAA -> Output
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.42, 0.88);
    this.composer.addPass(this.bloomPass);
    this.sunShaftsPass = new ShaderPass(SunShaftsShader);
    this.composer.addPass(this.sunShaftsPass);
    this.gradePass = new ShaderPass(FilmicGradeShader);
    this.composer.addPass(this.gradePass);
    this.smaaPass = new SMAAPass(w, h);
    this.composer.addPass(this.smaaPass);
    this.composer.addPass(new OutputPass());

    window.addEventListener('resize', this.handleResize);
  }

  private createCloudDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(2050, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.48);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: this.cloudTimeUniform,
        uDensity: this.cloudDensityUniform,
        uSunDir: { value: this.sunDirection },
        uCloudColor: this.cloudColorUniform,
        uShadowColor: this.cloudShadowUniform
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uDensity;
        uniform vec3 uSunDir;
        uniform vec3 uCloudColor;
        uniform vec3 uShadowColor;
        varying vec3 vDir;

        float hash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 5; i++) {
            s += vnoise(p) * a;
            p *= 2.04;
            a *= 0.5;
          }
          return s;
        }
        void main() {
          float elev = max(vDir.y, 0.0);
          if (elev < 0.03) discard;
          vec2 uv = vDir.xz / (elev + 0.22) * 1.1 + vec2(uTime * 0.008, uTime * 0.003);
          float n = fbm(uv);
          float c = smoothstep(0.82 - uDensity * 0.42, 0.96, n);
          float horizonFade = smoothstep(0.03, 0.24, elev);
          float sunLit = 0.55 + 0.45 * pow(max(dot(vDir, normalize(uSunDir)), 0.0), 3.0);
          vec3 col = mix(uShadowColor, uCloudColor, clamp(n * sunLit + 0.22, 0.0, 1.0));
          gl_FragColor = vec4(col, c * horizonFade * 0.72);
        }
      `
    });
    return new THREE.Mesh(geo, mat);
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    this.smaaPass.setSize(w, h);
  };

  applyGraphics(quality: GraphicsQuality, shadowsEnabled: boolean): void {
    this.currentQuality = quality;
    this.shadowsEnabled = shadowsEnabled;
    this.renderer.shadowMap.enabled = shadowsEnabled;
    this.sunLight.castShadow = shadowsEnabled;
    const dpr = window.devicePixelRatio || 1;
    let frustumD = 96;
    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.usePostProcessing = false;
      this.smaaPass.enabled = false;
      this.sunShaftsPass.enabled = false;
    } else if (quality === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.usePostProcessing = true;
      this.smaaPass.enabled = true;
      this.sunShaftsPass.enabled = true;
    } else if (quality === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.usePostProcessing = true;
      this.smaaPass.enabled = true;
      this.sunShaftsPass.enabled = true;
    } else {
      // ULTRA: 4096x4096 shadows with tighter frustum for razor-sharp foliage & ruin shadows!
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.sunLight.shadow.mapSize.set(4096, 4096);
      frustumD = 76;
      this.usePostProcessing = true;
      this.smaaPass.enabled = true;
      this.sunShaftsPass.enabled = true;
    }
    this.sunLight.shadow.camera.left = -frustumD;
    this.sunLight.shadow.camera.right = frustumD;
    this.sunLight.shadow.camera.top = frustumD;
    this.sunLight.shadow.camera.bottom = -frustumD;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
  }

  applyAtmosphere(map: MapConfig, timeOfDay: TimeOfDay, nvg: boolean, weather: WeatherType = 'clear'): void {
    this.currentMap = map;
    this.currentTime = timeOfDay;
    this.currentWeather = weather;
    this.nvgActive = nvg;

    let fogColor = new THREE.Color(map.fogColor);
    let fogDensity = map.fogDensity;
    let sunIntensity = Math.max(2.45, map.sunIntensity * 1.06);
    let sunColor = new THREE.Color(map.sunColor);
    let hemiIntensity = 1.12;
    let ambIntensity = 0.42;
    let fillIntensity = 0.58;
    let exposure = 0.72;
    let turbidity = 2.6;
    let rayleigh = 2.1;
    let mieCoeff = 0.0038;
    let mieDir = 0.76;
    let elevDeg = 38;
    let azimDeg = 132;
    let cloudDensity = 0.48;
    let cloudColor = new THREE.Color('#f7f6f0');
    let cloudShadow = new THREE.Color('#9db0c2');
    let scatter = new THREE.Color('#ffe5b4');

    if (map.id === 'factory_desert') {
      turbidity = 6.5;
      rayleigh = 1.15;
      elevDeg = 28;
      scatter.set('#f5dec0');
    } else if (map.id === 'snow_mountains') {
      turbidity = 2.1;
      rayleigh = 1.9;
      cloudDensity = 0.54;
      scatter.set('#eef6ff');
    }

    if (timeOfDay === 'morning') {
      elevDeg = 14;
      azimDeg = 72;
      turbidity = 6.2;
      rayleigh = 2.4;
      fogColor.set('#cfd7d6');
      fogDensity = map.fogDensity * 1.55;
      sunColor.set('#ffe2ba');
      sunIntensity = 2.15;
      hemiIntensity = 0.96;
      ambIntensity = 0.44;
      fillIntensity = 0.48;
      exposure = 0.86;
      cloudDensity = 0.56;
      cloudColor.set('#fff2de');
      cloudShadow.set('#8f9daa');
      scatter.set('#ffd9a0');
    } else if (timeOfDay === 'dusk') {
      elevDeg = 7;
      azimDeg = -65;
      turbidity = 9.0;
      rayleigh = 3.2;
      fogColor.set('#967a6c');
      fogDensity = map.fogDensity * 1.18;
      sunColor.set('#ffae6b');
      sunIntensity = 1.95;
      hemiIntensity = 0.75;
      ambIntensity = 0.36;
      fillIntensity = 0.38;
      exposure = 0.92;
      cloudDensity = 0.58;
      cloudColor.set('#ffd0aa');
      cloudShadow.set('#635f73');
      scatter.set('#ffaa66');
    } else if (timeOfDay === 'overcast') {
      turbidity = 12.0;
      rayleigh = 0.55;
      elevDeg = 46;
      fogColor.set('#cbc8be');
      fogDensity = map.fogDensity * 1.25;
      sunColor.set('#f5f1e6');
      sunIntensity = 1.6;
      hemiIntensity = 1.32;
      ambIntensity = 0.56;
      fillIntensity = 0.62;
      exposure = 0.92;
      cloudDensity = 0.85;
      cloudColor.set('#e5e3db');
      cloudShadow.set('#8f979e');
      scatter.set('#ebe6da');
    } else if (timeOfDay === 'night') {
      elevDeg = -8;
      turbidity = 1.2;
      rayleigh = 0.4;
      fogColor.set('#142030');
      fogDensity = map.fogDensity * 1.4;
      sunColor.set('#8fb0d8');
      sunIntensity = 0.7;
      hemiIntensity = 0.32;
      ambIntensity = 0.2;
      fillIntensity = 0.18;
      exposure = 0.85;
      cloudDensity = 0.35;
      cloudColor.set('#2b3b50');
      cloudShadow.set('#0e1622');
      scatter.set('#2a3e58');
    }

    // Weather atmosphere overrides (gameplay-coupled fog/rain/mist/snow!)
    if (weather === 'overcast') {
      turbidity = Math.max(turbidity, 10.5);
      cloudDensity = Math.max(cloudDensity, 0.82);
      sunIntensity *= 0.68;
      hemiIntensity *= 1.08;
      fogDensity *= 1.18;
      fogColor.lerp(new THREE.Color('#c2c6c4'), 0.45);
    } else if (weather === 'mist') {
      fogDensity = Math.max(fogDensity * 2.55, 0.0092);
      sunIntensity *= 0.72;
      cloudDensity = Math.max(cloudDensity, 0.72);
      fogColor.lerp(new THREE.Color('#cbd5d4'), 0.65);
    } else if (weather === 'rain') {
      turbidity = 12;
      cloudDensity = 0.9;
      sunIntensity *= 0.52;
      hemiIntensity *= 0.95;
      fogDensity = Math.max(fogDensity * 1.85, 0.0068);
      fogColor.lerp(new THREE.Color('#7f8a91'), 0.62);
      cloudColor.set('#aeb5b8');
      cloudShadow.set('#4c555c');
      exposure = Math.max(exposure, 0.92);
    } else if (weather === 'heavy_rain') {
      turbidity = 14;
      cloudDensity = 0.96;
      sunIntensity *= 0.36;
      hemiIntensity *= 0.82;
      fogDensity = Math.max(fogDensity * 2.75, 0.0102);
      fogColor.lerp(new THREE.Color('#5f6b73'), 0.78);
      cloudColor.set('#7d878e');
      cloudShadow.set('#30383e');
      exposure = Math.max(exposure, 0.98);
    } else if (weather === 'snow') {
      turbidity = 4.5;
      cloudDensity = 0.84;
      sunIntensity *= 0.78;
      fogDensity = Math.max(fogDensity * 1.9, 0.0072);
      fogColor.lerp(new THREE.Color('#dce4ec'), 0.6);
    }

    if (nvg) {
      fogColor.set('#1c4224');
      fogDensity = Math.max(0.0014, map.fogDensity * 0.65);
      sunColor.set('#b2ffc4');
      sunIntensity = Math.max(sunIntensity, 2.2);
      hemiIntensity = 1.45;
      ambIntensity = 0.92;
      fillIntensity = 0.5;
      exposure = 1.28;
      scatter.set('#44a85a');
    }

    // Configure physically-based THREE.Sky uniforms
    const phi = THREE.MathUtils.degToRad(90 - elevDeg);
    const theta = THREE.MathUtils.degToRad(azimDeg);
    this.sunDirection.setFromSphericalCoords(1, phi, theta).normalize();

    const skyUniforms = this.sky.material.uniforms;
    skyUniforms['turbidity'].value = turbidity;
    skyUniforms['rayleigh'].value = rayleigh;
    skyUniforms['mieCoefficient'].value = mieCoeff;
    skyUniforms['mieDirectionalG'].value = mieDir;
    skyUniforms['sunPosition'].value.copy(this.sunDirection);
    this.sky.visible = !nvg;
    this.cloudDome.visible = !nvg;
    this.cloudDensityUniform.value = cloudDensity;
    this.cloudColorUniform.value.copy(cloudColor);
    this.cloudShadowUniform.value.copy(cloudShadow);

    // Bake live Sky environment via PMREM for realistic PBR reflections & IBL!
    if (!nvg && timeOfDay !== 'night') {
      const envScene = new THREE.Scene();
      const skyClone = this.sky.clone();
      skyClone.material = this.sky.material.clone();
      envScene.add(skyClone);
      this.envRenderTarget?.dispose();
      this.envRenderTarget = this.pmremGenerator.fromScene(envScene, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      this.scene.environmentIntensity = timeOfDay === 'overcast' ? 0.48 : 0.56;
      (skyClone.material as THREE.Material).dispose();
    } else {
      this.scene.environment = null;
    }

    // Update lighting & volumetric height fog uniforms
    this.scene.background = fogColor.clone();
    this.scene.fog = new THREE.FogExp2(fogColor.getHex(), fogDensity);
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = sunIntensity;
    const sunOffset = this.sunDirection.clone().multiplyScalar(170);
    this.sunLight.position.copy(this.shadowTarget.position).add(sunOffset);
    this.sunLight.castShadow = this.shadowsEnabled && (timeOfDay !== 'night' || nvg);
    this.hemiLight.intensity = hemiIntensity;
    this.hemiLight.color.set(nvg ? '#75ff98' : timeOfDay === 'dusk' ? '#f2c1a0' : '#cbe0f4');
    this.hemiLight.groundColor.set(nvg ? '#2a4a2e' : map.id === 'snow_mountains' ? '#9cb0c4' : '#6f7e52');
    this.ambientLight.intensity = ambIntensity;
    this.ambientLight.color.set(nvg ? '#85ff9f' : '#cad6c8');
    this.fillLight.intensity = fillIntensity;
    this.renderer.toneMappingExposure = exposure;

    this.heightFogUniforms.uFogHeight.value = map.waterLevel > -15 ? map.waterLevel + 3.5 : 1.5;
    this.heightFogUniforms.uFogFalloff.value =
      weather === 'mist' || timeOfDay === 'morning' ? 0.042 : map.id === 'forest_ravine' ? 0.085 : 0.055;
    this.heightFogUniforms.uFogStrength.value =
      weather === 'mist' ? 0.96 : weather === 'heavy_rain' ? 0.92 : map.id === 'forest_ravine' ? 0.88 : 0.62;
    this.heightFogUniforms.uSunDir.value.copy(this.sunDirection);
    this.heightFogUniforms.uSunScatter.value.copy(scatter);

    this.gradePass.uniforms.uTint.value.set(
      nvg ? '#9dffb2' : weather === 'rain' || weather === 'heavy_rain' ? '#dce6ee' : timeOfDay === 'dusk' ? '#fff0de' : '#fffdf8'
    );
    this.sunShaftsPass.uniforms.uSunColor.value.copy(scatter);
    this.baseShaftIntensity =
      nvg || timeOfDay === 'night' || weather === 'heavy_rain' || weather === 'rain'
        ? 0.0
        : timeOfDay === 'morning' || timeOfDay === 'dusk'
          ? 0.36
          : weather === 'mist'
            ? 0.32
            : 0.22;
  }

  setNvg(active: boolean): void {
    if (this.nvgActive === active || !this.currentMap) return;
    this.applyAtmosphere(this.currentMap, this.currentTime, active, this.currentWeather);
  }

  updateAtmosphereTime(elapsedSec: number): void {
    this.cloudTimeUniform.value = elapsedSec;
  }

  updateShadowFocus(x: number, y: number, z: number): void {
    const snappedX = Math.round(x / 4) * 4;
    const snappedZ = Math.round(z / 4) * 4;
    const offset = this.sunDirection.clone().multiplyScalar(170);
    this.shadowTarget.position.set(snappedX, y, snappedZ);
    this.sunLight.position.set(snappedX + offset.x, y + offset.y, snappedZ + offset.z);
  }

  render(): void {
    if (this.usePostProcessing) {
      // Update screen-space volumetric god rays dynamically based on camera-to-sun alignment!
      if (this.sunShaftsPass.enabled && this.baseShaftIntensity > 0.005) {
        this.camera.getWorldDirection(this.tmpCamDir);
        const align = this.tmpCamDir.dot(this.sunDirection);
        if (align > 0.12) {
          this.tmpSunWorld.copy(this.camera.position).addScaledVector(this.sunDirection, 800).project(this.camera);
          const sx = this.tmpSunWorld.x * 0.5 + 0.5;
          const sy = this.tmpSunWorld.y * 0.5 + 0.5;
          const qualityScale = this.currentQuality === 'ultra' ? 1.15 : this.currentQuality === 'high' ? 1.0 : 0.78;
          const fade = Math.min(1, (align - 0.12) / 0.55);
          this.sunShaftsPass.uniforms.uSunScreenPos.value.set(sx, sy);
          this.sunShaftsPass.uniforms.uIntensity.value = this.baseShaftIntensity * fade * qualityScale;
        } else {
          this.sunShaftsPass.uniforms.uIntensity.value = 0.0;
        }
      } else {
        this.sunShaftsPass.uniforms.uIntensity.value = 0.0;
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.envRenderTarget?.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
