import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbState } from '../../types';

interface Props {
  state: OrbState;
  size?: number;
  audioLevel?: number;
  className?: string;
}

const STATE_CONFIG: Record<
  OrbState,
  { core: number; inner: number; accent: number; ring: number; speed: number; pulse: number; particleSpeed: number }
> = {
  idle: { core: 0x8b5cf6, inner: 0x38bdf8, accent: 0xc4b5fd, ring: 0xa78bfa, speed: 0.45, pulse: 0.04, particleSpeed: 0.18 },
  listening: { core: 0x38bdf8, inner: 0x60a5fa, accent: 0x818cf8, ring: 0x38bdf8, speed: 1.05, pulse: 0.12, particleSpeed: 0.48 },
  thinking: { core: 0x7c3aed, inner: 0xc4b5fd, accent: 0x38bdf8, ring: 0xc4b5fd, speed: 1.85, pulse: 0.09, particleSpeed: 1.15 },
  speaking: { core: 0x8b5cf6, inner: 0x38bdf8, accent: 0xf8fafc, ring: 0x38bdf8, speed: 1.3, pulse: 0.14, particleSpeed: 0.65 },
  error: { core: 0xef4444, inner: 0x991b1b, accent: 0xfca5a5, ring: 0xf87171, speed: 0.65, pulse: 0.06, particleSpeed: 0.25 },
};

const VERT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAmp;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vNoise;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  void main() {
    float n = noise(position * 2.2 + vec3(uTime * 0.55, uTime * 0.35, -uTime * 0.45));
    float n2 = noise(position * 4.5 - vec3(uTime * 0.8));
    float disp = (n * 0.65 + n2 * 0.35 - 0.5) * uAmp;
    vec3 newPos = position + normal * disp;
    vNoise = n;
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(newPos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG_SHADER = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uInnerColor;
  uniform vec3 uAccentColor;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vNoise;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, vNormal), 0.0), 2.4);
    float wave = sin(vNoise * 6.283 + uTime * 1.4) * 0.5 + 0.5;
    vec3 col = mix(uCoreColor, uInnerColor, wave * 0.72 + vNoise * 0.28);
    col = mix(col, uAccentColor, fresnel * 0.85);
    float alpha = 0.82 + fresnel * 0.18;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const StellaOrb3D: React.FC<Props> = ({ state, size = 200, audioLevel = 0, className = '' }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<OrbState>(state);
  const audioRef = useRef<number>(audioLevel);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    audioRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.z = 4.4;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const group = new THREE.Group();
    scene.add(group);

    // Core organic plasma sphere
    const coreGeo = new THREE.SphereGeometry(1.0, 64, 64);
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uAmp: { value: 0.1 },
        uCoreColor: { value: new THREE.Color(STATE_CONFIG.idle.core) },
        uInnerColor: { value: new THREE.Color(STATE_CONFIG.idle.inner) },
        uAccentColor: { value: new THREE.Color(STATE_CONFIG.idle.accent) },
      },
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    group.add(coreMesh);

    // Inner bright heart
    const heartGeo = new THREE.SphereGeometry(0.56, 32, 32);
    const heartMat = new THREE.MeshBasicMaterial({
      color: 0xe0e7ff,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
    });
    const heartMesh = new THREE.Mesh(heartGeo, heartMat);
    group.add(heartMesh);

    // Translucent outer glass shell
    const shellGeo = new THREE.SphereGeometry(1.18, 48, 48);
    const shellMat = new THREE.MeshBasicMaterial({
      color: 0xc4b5fd,
      transparent: true,
      opacity: 0.12,
      wireframe: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    group.add(shellMesh);

    // Two subtle orbital rings
    const ringGeo1 = new THREE.TorusGeometry(1.42, 0.012, 12, 120);
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: STATE_CONFIG.idle.ring,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
    });
    const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
    ring1.rotation.x = Math.PI * 0.36;
    ring1.rotation.y = Math.PI * 0.12;
    group.add(ring1);

    const ringGeo2 = new THREE.TorusGeometry(1.62, 0.008, 12, 120);
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.30,
      blending: THREE.AdditiveBlending,
    });
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
    ring2.rotation.x = -Math.PI * 0.32;
    ring2.rotation.z = Math.PI * 0.24;
    group.add(ring2);

    // Floating particle halo
    const particleCount = 110;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const r = 1.38 + Math.random() * 0.62;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const partGeo = new THREE.BufferGeometry();
    partGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const partMat = new THREE.PointsMaterial({
      color: 0xc4b5fd,
      size: 0.045,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = new THREE.Points(partGeo, partMat);
    group.add(particles);

    const targetCore = new THREE.Color();
    const targetInner = new THREE.Color();
    const targetAccent = new THREE.Color();
    const targetRing = new THREE.Color();

    let animId = 0;
    let simTime = 0;
    let lastTs = performance.now();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const cfg = STATE_CONFIG[stateRef.current];
      const audio = Math.max(0, Math.min(1, audioRef.current));
      simTime += dt * (cfg.speed + audio * 0.9);

      targetCore.setHex(cfg.core);
      targetInner.setHex(cfg.inner);
      targetAccent.setHex(cfg.accent);
      targetRing.setHex(cfg.ring);

      coreMat.uniforms.uTime.value = simTime;
      const desiredAmp = cfg.pulse + audio * 0.24;
      coreMat.uniforms.uAmp.value += (desiredAmp - coreMat.uniforms.uAmp.value) * 0.12;
      coreMat.uniforms.uCoreColor.value.lerp(targetCore, 0.06);
      coreMat.uniforms.uInnerColor.value.lerp(targetInner, 0.06);
      coreMat.uniforms.uAccentColor.value.lerp(targetAccent, 0.06);
      ringMat1.color.lerp(targetRing, 0.06);
      partMat.color.lerp(targetAccent, 0.06);

      const breathe = 1 + Math.sin(simTime * 1.4) * 0.025 + audio * 0.12;
      coreMesh.scale.setScalar(breathe);
      shellMesh.scale.setScalar(breathe * 1.02);
      heartMesh.scale.setScalar(0.95 + Math.sin(simTime * 2.4) * 0.06 + audio * 0.15);
      heartMat.opacity = 0.22 + (stateRef.current === 'thinking' ? 0.16 : 0) + audio * 0.2;

      group.position.y = Math.sin(now * 0.0014) * 0.08;
      ring1.rotation.z += dt * (0.32 * cfg.speed);
      ring2.rotation.y -= dt * (0.26 * cfg.speed);
      particles.rotation.y += dt * cfg.particleSpeed;
      particles.rotation.x += dt * (cfg.particleSpeed * 0.35);

      renderer.render(scene, camera);
    };
    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      coreGeo.dispose();
      coreMat.dispose();
      heartGeo.dispose();
      heartMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      ringGeo1.dispose();
      ringMat1.dispose();
      ringGeo2.dispose();
      ringMat2.dispose();
      partGeo.dispose();
      partMat.dispose();
      renderer.dispose();
    };
  }, [size]);

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      aria-label={`Stella 3D orb (${state})`}
      role="img"
    />
  );
};

export default StellaOrb3D;
