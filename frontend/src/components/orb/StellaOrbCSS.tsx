import React from 'react';
import type { OrbState } from '../../types';

interface Props {
  state: OrbState;
  size?: number;
  audioLevel?: number;
  className?: string;
}

const STATE_PALETTE: Record<OrbState, { core: string; outer: string; glow: string; ring: string }> = {
  idle: {
    core: 'radial-gradient(circle at 34% 30%, #E0E7FF 0%, #8B5CF6 42%, #38BDF8 78%, #101426 100%)',
    outer: 'rgba(139, 92, 246, 0.28)',
    glow: '0 0 60px rgba(139, 92, 246, 0.42), 0 0 110px rgba(56, 189, 248, 0.24)',
    ring: 'rgba(196, 181, 253, 0.45)',
  },
  listening: {
    core: 'radial-gradient(circle at 35% 28%, #E0F2FE 0%, #38BDF8 44%, #6366F1 82%, #0F172A 100%)',
    outer: 'rgba(56, 189, 248, 0.38)',
    glow: '0 0 75px rgba(56, 189, 248, 0.62), 0 0 130px rgba(139, 92, 246, 0.32)',
    ring: 'rgba(56, 189, 248, 0.72)',
  },
  thinking: {
    core: 'radial-gradient(circle at 40% 30%, #F5F3FF 0%, #A78BFA 38%, #7C3AED 74%, #1E1B4B 100%)',
    outer: 'rgba(139, 92, 246, 0.42)',
    glow: '0 0 80px rgba(139, 92, 246, 0.68), 0 0 120px rgba(196, 181, 253, 0.34)',
    ring: 'rgba(196, 181, 253, 0.78)',
  },
  speaking: {
    core: 'radial-gradient(circle at 32% 32%, #F8FAFC 0%, #38BDF8 36%, #8B5CF6 72%, #1E1B4B 100%)',
    outer: 'rgba(139, 92, 246, 0.38)',
    glow: '0 0 85px rgba(56, 189, 248, 0.56), 0 0 140px rgba(139, 92, 246, 0.46)',
    ring: 'rgba(167, 139, 250, 0.75)',
  },
  error: {
    core: 'radial-gradient(circle at 34% 30%, #FEE2E2 0%, #F87171 42%, #991B1B 82%, #1F1215 100%)',
    outer: 'rgba(248, 113, 113, 0.30)',
    glow: '0 0 60px rgba(248, 113, 113, 0.48), 0 0 100px rgba(153, 27, 27, 0.25)',
    ring: 'rgba(252, 165, 165, 0.6)',
  },
};

export const StellaOrbCSS: React.FC<Props> = ({ state, size = 180, audioLevel = 0, className = '' }) => {
  const pal = STATE_PALETTE[state];
  const scaleBoost = 1 + Math.min(0.18, audioLevel * 0.22);
  const ringClass = state === 'thinking' ? 'animate-stella-spin-fast' : 'animate-stella-spin';

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      aria-label={`Stella avatar (${state})`}
      role="img"
    >
      {/* Ambient pulse rings for active states */}
      {(state === 'listening' || state === 'speaking') && (
        <>
          <span
            className="absolute rounded-full animate-stella-pulse-ring pointer-events-none"
            style={{
              width: size * 0.72,
              height: size * 0.72,
              border: `1.5px solid ${pal.ring}`,
            }}
          />
          <span
            className="absolute rounded-full animate-stella-pulse-ring pointer-events-none"
            style={{
              width: size * 0.72,
              height: size * 0.72,
              border: `1px solid ${pal.ring}`,
              animationDelay: '0.9s',
            }}
          />
        </>
      )}

      {/* Soft outer halo */}
      <div
        className="absolute rounded-full blur-2xl transition-all duration-500 pointer-events-none"
        style={{
          width: size * 0.86,
          height: size * 0.86,
          background: pal.outer,
          transform: `scale(${scaleBoost})`,
        }}
      />

      {/* Orbital rings */}
      <div
        className={`absolute rounded-full pointer-events-none ${ringClass}`}
        style={{
          width: size * 0.88,
          height: size * 0.88,
          border: `1px solid ${pal.ring}`,
          borderTopColor: 'transparent',
          borderRightColor: 'transparent',
          transform: 'rotateX(68deg)',
          opacity: 0.75,
        }}
      />
      <div
        className="absolute rounded-full pointer-events-none animate-stella-spin-reverse"
        style={{
          width: size * 0.94,
          height: size * 0.94,
          border: `1px dashed ${pal.ring}`,
          opacity: state === 'thinking' ? 0.65 : 0.28,
        }}
      />

      {/* Core glass energy sphere */}
      <div
        className={`relative rounded-full transition-all duration-300 ${state === 'idle' ? 'animate-stella-float' : ''}`}
        style={{
          width: size * 0.62,
          height: size * 0.62,
          background: pal.core,
          boxShadow: `${pal.glow}, inset 0 0 28px rgba(255,255,255,0.42)`,
          transform: `scale(${scaleBoost})`,
        }}
      >
        {/* Specular highlight */}
        <div
          className="absolute rounded-full pointer-events-none"
          style={{
            top: '14%',
            left: '18%',
            width: '34%',
            height: '24%',
            background: 'radial-gradient(ellipse, rgba(255,255,255,0.72), transparent 72%)',
            transform: 'rotate(-24deg)',
          }}
        />
        {/* Rotating internal energy swirl */}
        <div
          className={`absolute inset-2 rounded-full pointer-events-none ${ringClass}`}
          style={{
            background:
              'conic-gradient(from 0deg, transparent 0%, rgba(255,255,255,0.28) 22%, transparent 46%, rgba(56,189,248,0.32) 72%, transparent 100%)',
            filter: 'blur(6px)',
            opacity: state === 'thinking' ? 0.95 : 0.55,
          }}
        />
      </div>
    </div>
  );
};
