import React, { Suspense, lazy, useEffect, useState } from 'react';
import type { OrbState } from '../../types';
import { StellaOrbCSS } from './StellaOrbCSS';

const StellaOrb3D = lazy(() => import('./StellaOrb3D'));

interface Props {
  state: OrbState;
  size?: number;
  audioLevel?: number;
  rendererMode?: 'auto' | '3d' | 'css';
  className?: string;
}

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

class OrbErrorBoundary extends React.Component<{ fallback: React.ReactNode; children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export const StellaOrb: React.FC<Props> = ({
  state,
  size = 180,
  audioLevel = 0,
  rendererMode = 'auto',
  className = '',
}) => {
  const [canUse3D, setCanUse3D] = useState(false);

  useEffect(() => {
    if (rendererMode === 'css') {
      setCanUse3D(false);
      return;
    }
    if (rendererMode === '3d') {
      setCanUse3D(detectWebGL());
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setCanUse3D(!reduced && detectWebGL());
  }, [rendererMode]);

  const fallback = <StellaOrbCSS state={state} size={size} audioLevel={audioLevel} className={className} />;

  if (!canUse3D) {
    return fallback;
  }

  return (
    <OrbErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <StellaOrb3D state={state} size={size} audioLevel={audioLevel} className={className} />
      </Suspense>
    </OrbErrorBoundary>
  );
};
