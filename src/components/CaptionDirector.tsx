import React from 'react';
import { AbsoluteFill, useVideoConfig, Sequence } from 'remotion';
import { CinematicDocumentaryCaption } from './CinematicDocumentaryCaption';
import { HighlightReelCaption } from './HighlightReelCaption';
import { KineticStack } from './KineticStack';

export type WordTiming = {
    word: string;
    start: number;
    end: number;
    isHighlight?: boolean;
};

interface TimedChunk {
    words: any[];
    start_ms: number;
    end_ms: number;
}

const FILLER_HERO_RE = /^(even|and|but|yet|so|or|for|nor|in|on|at|by|to|from|with|when|while|as|if|that|this|these|those|which|what|who|here|there|now|then|also|just|still)\b/i;

function buildTimedChunks(words: any[]): TimedChunk[] {
    const chunks: TimedChunk[] = [];
    let cur: any[] = [];

    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (cur.length > 0 && /^[.,!?;:'’]/.test(w.word)) {
            cur[cur.length - 1].word += w.word;
            cur[cur.length - 1].end_ms = w.end_ms;
        } else {
            cur.push({ ...w });
        }

        if (cur.length >= 6 || /[.!?]/.test(w.word) || i === words.length - 1) {
            chunks.push({
                words: cur,
                start_ms: cur[0].start_ms,
                end_ms: cur[cur.length - 1].end_ms,
            });
            cur = [];
        }
    }
    return chunks;
}

/**
 * Unified Cinema Caption Director:
 * - Zero Frankenstein styling: consolidates legacy pill/neon presets into one cohesive documentary family.
 * - Never fires HeroKineticCaption on filler/connector clauses ("Even in 2025", "By 2025", "And yet").
 * - Automatically stays silent whenever a transparent reactive_overlay or animated_explanation owns the frame.
 * - Adds a subtle bottom optical scrim so captions remain razor-readable over bright white lab/outdoor footage.
 */
export const CaptionDirector = ({ scene }: any) => {
    const { fps } = useVideoConfig();
    if (!scene) return null;

    const gType = String(scene.graphics?.graphics_type || '').toLowerCase();
    if (gType === 'animatednumber' || gType === 'animated_number') return null;

    const sType = (scene.scene_type || scene.visual?.scene_type || '').toLowerCase();
    if (
        sType === 'animated_explanation' ||
        sType === 'floating_cards' ||
        (scene.floating_cards_payload && Object.keys(scene.floating_cards_payload).length > 0) ||
        (scene.visual?.floating_cards_payload && Object.keys(scene.visual.floating_cards_payload).length > 0)
    ) {
        return null;
    }

    const hasReactiveOverlay = Boolean(
        scene.overlay_video_path ||
        scene.visual?.overlay_video_path ||
        (scene.reactive_overlay && Object.keys(scene.reactive_overlay).length > 0)
    );
    if (hasReactiveOverlay) return null;

    let preset = scene.caption_preset || scene.visual?.caption_preset || 'none';
    if (preset === 'none') return null;

    const words = scene.words || [];
    if (words.length === 0) return null;

    const fullText = words.map((w: any) => String(w.word || '')).join(' ').trim();
    const sceneStartMs = scene.timing?.start_ms || 0;
    const durationFrames = Math.max(1, Math.round(((scene.timing?.duration_ms || 3000) / 1000) * fps));

    // Guard: HeroKineticCaption strictly reserved for 1-3 word non-filler punchlines
    if (preset === 'HeroKineticCaption') {
        if (words.length <= 3 && !FILLER_HERO_RE.test(fullText)) {
            const hookWords = words.slice(0, 3).map((w: any) => w.word);
            return (
                <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 100 }}>
                    <KineticStack
                        words={hookWords}
                        side="left"
                        layoutType="A"
                        durationFrames={durationFrames}
                    />
                </AbsoluteFill>
            );
        }
        preset = 'CinematicDocumentaryCaption';
    }

    // Consolidate legacy clashing presets into unified documentary typography
    const useHighlight = preset === 'HighlightReelCaption';
    const chunks = buildTimedChunks(words);

    return (
        <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 100 }}>
            {/* Subtle bottom optical scrim guarantees legibility over bright daylight/lab B-roll */}
            <div
                style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: '28%',
                    background: 'linear-gradient(to top, rgba(4,7,14,0.62) 0%, rgba(4,7,14,0.22) 55%, rgba(4,7,14,0) 100%)',
                    pointerEvents: 'none',
                }}
            />
            {chunks.map((chunk, i) => {
                const chunkStartFrame = Math.max(0, Math.round(((chunk.start_ms - sceneStartMs) / 1000) * fps));
                let chunkDurationFrames = Math.max(1, Math.round(((chunk.end_ms - chunk.start_ms) / 1000) * fps));

                if (i < chunks.length - 1) {
                    const nextStartFrame = Math.max(0, Math.round(((chunks[i + 1].start_ms - sceneStartMs) / 1000) * fps));
                    chunkDurationFrames = Math.max(1, nextStartFrame - chunkStartFrame);
                } else {
                    chunkDurationFrames += 12;
                }

                const script: WordTiming[] = chunk.words.map((w) => {
                    const absStart = Math.max(0, Math.round(((w.start_ms - sceneStartMs) / 1000) * fps));
                    const absEnd = Math.max(0, Math.round(((w.end_ms - sceneStartMs) / 1000) * fps));
                    return {
                        word: w.word,
                        start: Math.max(0, absStart - chunkStartFrame),
                        end: Math.max(0, absEnd - chunkStartFrame),
                        isHighlight: Boolean(w.isHighlight || /\d/.test(w.word)),
                    };
                });

                const CaptionComponent = useHighlight ? (
                    <HighlightReelCaption script={script} />
                ) : (
                    <CinematicDocumentaryCaption script={script} />
                );

                return (
                    <Sequence key={i} from={chunkStartFrame} durationInFrames={chunkDurationFrames}>
                        {CaptionComponent}
                    </Sequence>
                );
            })}
        </AbsoluteFill>
    );
};
