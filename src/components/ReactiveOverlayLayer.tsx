import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  staticFile as remotionStaticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export interface FootageFxSpec {
  preset?:
    | 'impact_shake'
    | 'rack_focus_dim'
    | 'reframe_push'
    | 'shock_flash'
    | 'subtle_push'
    | 'beat_step_zoom'
    | 'dolly_in'
    | 'dolly_out'
    | 'whip_settle'
    | string;
  trigger_start_ms?: number;
  word_beat_times_ms?: number[];
  zone?: string;
  intensity?: number;
  sfx_cue?: string;
}

export interface FootageFxResult {
  wrapperStyle: React.CSSProperties;
  flashOpacity: number;
  rgbSplitPx: number;
  dimOverlayOpacity: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const normalizeStaticPath = (rawPath: string): string => {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) return '';
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  const clean = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
  const rel = clean.startsWith('public/') ? clean.slice('public/'.length) : clean;
  if (!rel || rel.endsWith('/')) return '';
  return remotionStaticFile(rel);
};

export function useFootageFx(
  footageFx: FootageFxSpec | null | undefined,
  sceneStartMs: number,
  sceneDurationMs: number,
): FootageFxResult {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const neutral: FootageFxResult = {
    wrapperStyle: { width: '100%', height: '100%', willChange: 'transform, filter' },
    flashOpacity: 0,
    rgbSplitPx: 0,
    dimOverlayOpacity: 0,
  };

  if (!footageFx || !footageFx.preset) return neutral;

  const preset = String(footageFx.preset).toLowerCase();
  const intensity = clamp(Number(footageFx.intensity ?? 0.85), 0.15, 1.2);
  const triggerRelSec = Math.max(0, ((footageFx.trigger_start_ms ?? sceneStartMs) - sceneStartMs) / 1000);
  const sceneDurSec = Math.max(0.5, sceneDurationMs / 1000);
  const t = frame / Math.max(1, fps);
  const dt = t - triggerRelSec;

  let scale = 1.0;
  let tx = 0;
  let ty = 0;
  let rotDeg = 0;
  let blurPx = 0;
  let brightness = 1.0;
  let saturate = 1.0;
  let flashOpacity = 0;
  let rgbSplitPx = 0;
  let dimOverlayOpacity = 0;

  if (preset === 'impact_shake' && dt >= 0) {
    const env = Math.exp(-dt * 9.5) * intensity;
    tx = Math.sin(dt * 86) * 22 * env;
    ty = Math.cos(dt * 74 + 0.8) * 14 * env;
    rotDeg = Math.sin(dt * 68) * 1.15 * env;
    scale = interpolate(dt, [0, 0.09, 0.55], [1.0, 1.075, 1.035], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    rgbSplitPx = dt < 0.14 ? (1 - dt / 0.14) * 7 * intensity : 0;
    flashOpacity = dt < 0.10 ? (1 - dt / 0.10) * 0.22 * intensity : 0;
  } else if (preset === 'beat_step_zoom') {
    const rawBeats = Array.isArray(footageFx.word_beat_times_ms) && footageFx.word_beat_times_ms.length > 0
      ? footageFx.word_beat_times_ms.map((ms) => Math.max(0, (Number(ms) - sceneStartMs) / 1000))
      : [triggerRelSec, triggerRelSec + 0.34, triggerRelSec + 0.68];
    const beats = rawBeats.slice(0, 5);
    let stepScale = 1.0;
    let microKickY = 0;
    let activeImpulse = 0;
    for (let i = 0; i < beats.length; i++) {
      const bdt = t - beats[i];
      if (bdt >= 0) {
        const p = clamp(bdt / 0.14, 0, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        stepScale += 0.032 * eased * intensity;
        const env = Math.exp(-bdt * 12) * intensity;
        microKickY += Math.sin(bdt * 42) * 5.5 * env;
        activeImpulse = Math.max(activeImpulse, env);
      }
    }
    const firstBeat = beats[0] ?? triggerRelSec;
    const dimEnter = interpolate(t, [firstBeat - 0.08, firstBeat + 0.18], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const dimExit = interpolate(t, [Math.max(0.25, sceneDurSec - 0.30), sceneDurSec], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const dk = dimEnter * dimExit * intensity;
    scale = clamp(stepScale, 1.0, 1.18);
    ty = microKickY;
    blurPx = 3.2 * dk;
    brightness = 1.0 - 0.20 * dk;
    dimOverlayOpacity = 0.20 * dk;
    rgbSplitPx = activeImpulse > 0.35 ? activeImpulse * 4.5 : 0;
  } else if (preset === 'rack_focus_dim') {
    const enter = interpolate(dt, [-0.08, 0.24], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const exit = interpolate(t, [Math.max(0.2, sceneDurSec - 0.35), sceneDurSec], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const k = enter * exit * intensity;
    blurPx = 5.5 * k;
    brightness = 1.0 - 0.28 * k;
    saturate = 1.0 - 0.18 * k;
    scale = 1.0 + 0.045 * k;
    dimOverlayOpacity = 0.24 * k;
  } else if (preset === 'reframe_push') {
    const k = interpolate(dt, [-0.06, 0.45], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const eased = 1 - Math.pow(1 - k, 3);
    const zone = String(footageFx.zone || 'upper_right').toLowerCase();
    const panSignX = zone.includes('right') ? -1 : zone.includes('left') ? 1 : 0;
    const panSignY = zone.includes('upper') ? 1 : zone.includes('lower') ? -1 : 0;
    scale = 1.02 + 0.075 * eased * intensity;
    tx = panSignX * 42 * eased * intensity;
    ty = panSignY * 18 * eased * intensity;
  } else if (preset === 'shock_flash' && dt >= 0) {
    const env = Math.exp(-dt * 14) * intensity;
    flashOpacity = env * 0.42;
    rgbSplitPx = env * 9;
    scale = 1.0 + 0.06 * Math.exp(-dt * 6) * intensity;
    brightness = 1.0 + 0.35 * env;
  } else if (preset === 'dolly_in') {
    const k = interpolate(t, [0, sceneDurSec], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const eased = 1 - Math.pow(1 - k, 2.2);
    scale = 1.0 + 0.095 * eased * intensity;
  } else if (preset === 'dolly_out') {
    const k = interpolate(t, [0, sceneDurSec], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const eased = 1 - Math.pow(1 - k, 2.2);
    scale = 1.095 - 0.095 * eased * intensity;
  } else if (preset === 'whip_settle') {
    const p = clamp(t / 0.28, 0, 1);
    const ease = 1 - Math.pow(1 - p, 4);
    const zone = String(footageFx.zone || 'upper_right').toLowerCase();
    const dir = zone.includes('left') ? -1 : 1;
    tx = dir * (1 - ease) * 58 * intensity;
    scale = 1.05 - 0.025 * ease + 0.03 * clamp(t / sceneDurSec, 0, 1);
    blurPx = (1 - ease) * 2.4 * intensity;
  } else if (preset === 'subtle_push') {
    const k = interpolate(t, [0, sceneDurSec], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    scale = 1.0 + 0.065 * k * intensity;
  }

  const filters: string[] = [];
  if (blurPx > 0.05) filters.push(`blur(${blurPx.toFixed(2)}px)`);
  if (Math.abs(brightness - 1) > 0.005) filters.push(`brightness(${brightness.toFixed(3)})`);
  if (Math.abs(saturate - 1) > 0.005) filters.push(`saturate(${saturate.toFixed(3)})`);

  return {
    wrapperStyle: {
      width: '100%',
      height: '100%',
      transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)}) rotate(${rotDeg.toFixed(3)}deg)`,
      filter: filters.length > 0 ? filters.join(' ') : undefined,
      willChange: 'transform, filter',
    },
    flashOpacity,
    rgbSplitPx,
    dimOverlayOpacity,
  };
}

interface ReactiveFootageSceneProps {
  footageFx?: FootageFxSpec | null;
  overlayVideoPath?: string | null;
  behindSubjectMaskPath?: string | null;
  sceneStartMs: number;
  sceneDurationMs: number;
  children: React.ReactNode;
}

export const ReactiveFootageScene: React.FC<ReactiveFootageSceneProps> = ({
  footageFx,
  overlayVideoPath,
  behindSubjectMaskPath,
  sceneStartMs,
  sceneDurationMs,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const overlaySrc = overlayVideoPath ? normalizeStaticPath(overlayVideoPath) : '';
  const maskSrc = behindSubjectMaskPath ? normalizeStaticPath(behindSubjectMaskPath) : '';
  const hasFx = Boolean(footageFx && footageFx.preset);

  const { wrapperStyle, flashOpacity, rgbSplitPx, dimOverlayOpacity } = useFootageFx(
    footageFx,
    sceneStartMs,
    sceneDurationMs,
  );

  if (!hasFx && !overlaySrc && !maskSrc) {
    return <AbsoluteFill>{children}</AbsoluteFill>;
  }

  const t = frame / Math.max(1, fps);
  const sceneDurSec = Math.max(0.5, sceneDurationMs / 1000);
  const trigSec = Math.max(0, ((footageFx?.trigger_start_ms ?? sceneStartMs) - sceneStartMs) / 1000);
  const scrimIn = interpolate(t, [trigSec - 0.10, trigSec + 0.16], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const scrimOut = interpolate(t, [Math.max(0.2, sceneDurSec - 0.28), sceneDurSec], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const scrimOpacity = clamp(scrimIn * scrimOut, 0, 1);

  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#000' }}>
      <AbsoluteFill style={wrapperStyle}>
        {children}
      </AbsoluteFill>

      {rgbSplitPx > 0.5 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            boxShadow: `inset ${rgbSplitPx.toFixed(1)}px 0 24px rgba(239,68,68,0.38), inset ${(-rgbSplitPx).toFixed(1)}px 0 24px rgba(56,189,248,0.38)`,
          }}
        />
      )}

      {dimOverlayOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            backgroundColor: `rgba(4, 7, 14, ${dimOverlayOpacity.toFixed(3)})`,
          }}
        />
      )}

      {overlaySrc && scrimOpacity > 0.01 && (() => {
        const z = String(footageFx?.zone || 'center_punch').toLowerCase();
        const grad =
          z === 'upper_right'
            ? 'radial-gradient(ellipse 52% 46% at 86% 18%, rgba(4,7,14,0.58) 0%, rgba(4,7,14,0.20) 55%, rgba(4,7,14,0) 100%)'
            : z === 'upper_left'
            ? 'radial-gradient(ellipse 52% 46% at 14% 18%, rgba(4,7,14,0.58) 0%, rgba(4,7,14,0.20) 55%, rgba(4,7,14,0) 100%)'
            : z === 'lower_left'
            ? 'radial-gradient(ellipse 56% 42% at 18% 86%, rgba(4,7,14,0.62) 0%, rgba(4,7,14,0.22) 55%, rgba(4,7,14,0) 100%)'
            : z === 'lower_right'
            ? 'radial-gradient(ellipse 56% 42% at 82% 86%, rgba(4,7,14,0.62) 0%, rgba(4,7,14,0.22) 55%, rgba(4,7,14,0) 100%)'
            : 'radial-gradient(ellipse 68% 58% at 50% 50%, rgba(4,7,14,0.56) 0%, rgba(4,7,14,0.20) 60%, rgba(4,7,14,0) 100%)';
        return (
          <AbsoluteFill
            style={{
              pointerEvents: 'none',
              opacity: scrimOpacity,
              background: grad,
            }}
          />
        );
      })()}

      {overlaySrc && (
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          <OffthreadVideo
            src={overlaySrc}
            muted
            transparent
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            onError={(e) => console.warn('[ReactiveOverlay] Non-fatal decode error:', overlaySrc, e)}
          />
        </AbsoluteFill>
      )}

      {maskSrc && (
        <AbsoluteFill style={{ ...wrapperStyle, pointerEvents: 'none' }}>
          <OffthreadVideo
            src={maskSrc}
            muted
            transparent
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            onError={(e) => console.warn('[ReactiveOverlay] Non-fatal mask decode error:', maskSrc, e)}
          />
        </AbsoluteFill>
      )}

      {flashOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            backgroundColor: `rgba(255, 255, 255, ${flashOpacity.toFixed(3)})`,
            mixBlendMode: 'overlay',
          }}
        />
      )}
    </AbsoluteFill>
  );
};
