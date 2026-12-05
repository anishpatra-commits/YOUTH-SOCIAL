import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import {
  createStudySessionDoc,
  issueDemonstratedAchievement,
  updateStudySessionResult,
  type DifficultyTier,
} from '../lib/studyStorage';
import { syncMasteredKnowledgeNodes } from '../lib/sprint2Storage';
import { syncPortfolioStats } from '../lib/statsStorage';
import { LiquidGlassSurface } from './LiquidGlassSurface';

export interface OralDefenseCompletion {
  score: number;
  mastery_state: 'needs_recovery' | 'demonstrated';
  feedback: string;
  missed_tags: string[];
  constellationMessage: string | null;
  badgeNotice: string | null;
  proof_artifact_svg: string;
  cryptographic_hash: string | null;
}

interface LiveOralDefenseModalProps {
  sessionId: string;
  subject: string;
  curriculumTopic: string;
  difficulty: DifficultyTier;
  materialHash: string;
  inputType: 'notes' | 'image' | 'pdf';
  conceptTags: string[];
  onClose: () => void;
  onDefenseCompleted: (result: OralDefenseCompletion) => void;
}

interface TranscriptTurn {
  speaker: 'student' | 'peer';
  text: string;
}

function downsampleTo16kInt16Base64(input: Float32Array, inputSampleRate: number): string {
  const targetRate = 16000;
  let samples: Float32Array;
  if (inputSampleRate === targetRate) {
    samples = input;
  } else {
    const ratio = inputSampleRate / targetRate;
    const newLength = Math.max(1, Math.floor(input.length / ratio));
    samples = new Float32Array(newLength);
    for (let i = 0; i < newLength; i += 1) {
      const idx = i * ratio;
      const idxFloor = Math.floor(idx);
      const idxCeil = Math.min(input.length - 1, idxFloor + 1);
      const frac = idx - idxFloor;
      samples[i] = input[idxFloor] * (1 - frac) + input[idxCeil] * frac;
    }
  }

  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64Pcm24kToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i += 1) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function LiveOralDefenseModal({
  sessionId,
  subject,
  curriculumTopic,
  difficulty,
  materialHash,
  inputType,
  conceptTags,
  onClose,
  onDefenseCompleted,
}: LiveOralDefenseModalProps) {
  const { user, getIdToken } = useAuth();

  const [secondsLeft, setSecondsLeft] = useState(90);
  const [status, setStatus] = useState<'connecting' | 'live' | 'grading' | 'error'>('connecting');
  const [statusMessage, setStatusMessage] = useState('Connecting to your curious study peer...');
  const [micState, setMicState] = useState<'pending' | 'active' | 'blocked' | 'muted'>('pending');
  const [micLevel, setMicLevel] = useState(0);
  const [peerSpeaking, setPeerSpeaking] = useState(false);
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [typedReply, setTypedReply] = useState('');
  const [liveModelName, setLiveModelName] = useState('gemini-4-live');

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const finishedRef = useRef(false);
  const turnsRef = useRef<TranscriptTurn[]>([]);
  const micMutedRef = useRef(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const appendTurn = useCallback((speaker: 'student' | 'peer', deltaText: string) => {
    const clean = deltaText.trim();
    if (!clean) return;
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      let next: TranscriptTurn[];
      if (last && last.speaker === speaker) {
        const joined = `${last.text} ${clean}`.replace(/\s+/g, ' ').trim();
        next = [...prev.slice(0, -1), { speaker, text: joined }];
      } else {
        next = [...prev, { speaker, text: clean }];
      }
      turnsRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  const stopAudioAndSocket = useCallback(() => {
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current = [];

    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      void inputCtxRef.current.close();
    }
    inputCtxRef.current = null;

    if (outputCtxRef.current && outputCtxRef.current.state !== 'closed') {
      void outputCtxRef.current.close();
    }
    outputCtxRef.current = null;

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  }, []);

  const handleFinishDefense = useCallback(async () => {
    if (finishedRef.current || !user) return;
    finishedRef.current = true;
    setStatus('grading');
    setStatusMessage('Scoring conceptual clarity with Decisions API...');
    stopAudioAndSocket();

    try {
      const token = await getIdToken();

      // Ensure a live_oral study_sessions doc exists (skip overwrite on retry)
      const existingSession = await getDoc(doc(db, 'study_sessions', sessionId)).catch(() => null);
      if (!existingSession?.exists()) {
        await createStudySessionDoc({
          sessionId,
          uid: user.uid,
          subject,
          curriculum_topic: curriculumTopic,
          difficulty,
          material_hash: materialHash,
          input_type: inputType,
          mode: 'live_oral',
          concept_tags: conceptTags,
        });
      }

      const gradeResp = await fetch('/api/study-proof/oral-grade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          session_id: sessionId,
          subject,
          curriculum_topic: curriculumTopic,
          concept_tags: conceptTags,
          transcript_turns: turnsRef.current,
        }),
      });

      const gradeData = (await gradeResp.json()) as {
        score: number;
        mastery_state: 'needs_recovery' | 'demonstrated';
        mastered_tags: Array<{ label: string; summary: string }>;
        missed_tags: string[];
        feedback: string;
        cryptographic_hash: string | null;
        error?: string;
      };

      if (!gradeResp.ok) {
        throw new Error(gradeData.error || 'Could not score Oral Defense.');
      }

      await updateStudySessionResult({
        sessionId,
        missed_tags: gradeData.missed_tags,
        score: gradeData.score,
        mastery_state: gradeData.mastery_state,
        recovery_completed: false,
      });

      let constellationMessage: string | null = null;
      let badgeNotice: string | null = null;
      let proofArtifactSvg = '';
      let finalHash = gradeData.cryptographic_hash;

      if (gradeData.mastery_state === 'demonstrated' && gradeData.cryptographic_hash) {
        const achievementId = `ach_${sessionId}`;
        const achievementTitle = `Oral Defense: ${curriculumTopic}`;

        try {
          const badgeResp = await fetch('/api/achievements/mint-badge', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              achievement_id: achievementId,
              title: achievementTitle,
              subject,
              concept_tags: conceptTags,
              verification_level: 'demonstrated',
              quiz_score: gradeData.score,
              recovery_used: false,
            }),
          });
          const badgeData = (await badgeResp.json()) as {
            proof_artifact_svg?: string;
            cryptographic_hash?: string;
            badge_error?: string;
          };
          if (badgeData.cryptographic_hash) {
            finalHash = badgeData.cryptographic_hash;
          }
          if (badgeData.proof_artifact_svg) {
            proofArtifactSvg = badgeData.proof_artifact_svg;
          } else if (badgeData.badge_error) {
            badgeNotice = badgeData.badge_error;
          }
        } catch {
          badgeNotice = 'Milestone verified; custom crest generation was skipped.';
        }

        await issueDemonstratedAchievement({
          achievementId,
          uid: user.uid,
          sessionId,
          title: achievementTitle,
          subject,
          concept_tags: conceptTags,
          quiz_score: gradeData.score,
          recovery_used: false,
          cryptographic_hash: finalHash || gradeData.cryptographic_hash,
          proof_artifact_svg: proofArtifactSvg,
        });

        const conceptsToEmbed =
          gradeData.mastered_tags.length > 0
            ? gradeData.mastered_tags
            : conceptTags.slice(0, 3).map((tag) => ({
                label: tag,
                summary: `Verbally defended ${tag} in ${curriculumTopic}.`,
              }));

        try {
          const embedResp = await fetch('/api/constellation/embed', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              subject,
              curriculum_topic: curriculumTopic,
              concepts: conceptsToEmbed,
            }),
          });
          if (embedResp.ok) {
            const embedData = (await embedResp.json()) as {
              embeddings: Array<{ label: string; summary: string; values: number[] }>;
            };
            const syncRes = await syncMasteredKnowledgeNodes({
              uid: user.uid,
              subject,
              masteryScore: Math.max(0.75, gradeData.score / 100),
              embeddedConcepts: embedData.embeddings,
            });
            void syncPortfolioStats(getIdToken);
            constellationMessage = `Added ${syncRes.createdOrUpdated} star${
              syncRes.createdOrUpdated === 1 ? '' : 's'
            } to My Constellation${
              syncRes.linksCreated > 0
                ? ` (${syncRes.linksCreated} semantic link${syncRes.linksCreated === 1 ? '' : 's'} formed)`
                : ''
            }.`;
          }
        } catch {
          // Non-blocking constellation sync
        }
      }

      onDefenseCompleted({
        score: gradeData.score,
        mastery_state: gradeData.mastery_state,
        feedback: gradeData.feedback,
        missed_tags: gradeData.missed_tags,
        constellationMessage,
        badgeNotice,
        proof_artifact_svg: proofArtifactSvg,
        cryptographic_hash: finalHash,
      });
    } catch (err) {
      finishedRef.current = false;
      setStatus('error');
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to complete Oral Defense grading.'
      );
    }
  }, [
    user,
    getIdToken,
    stopAudioAndSocket,
    sessionId,
    subject,
    curriculumTopic,
    difficulty,
    materialHash,
    inputType,
    conceptTags,
    onDefenseCompleted,
  ]);

  useEffect(() => {
    let cancelled = false;

    async function bootSession() {
      try {
        const token = await getIdToken();
        if (cancelled) return;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const outputCtx = new AudioCtx({ sampleRate: 24000 });
        if (outputCtx.state === 'suspended') {
          await outputCtx.resume().catch(() => undefined);
        }
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;

        const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live-defense`);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'init',
              token,
              subject,
              curriculum_topic: curriculumTopic,
              concept_tags: conceptTags,
            })
          );
        };

        ws.onmessage = (event) => {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            text?: string;
            model?: string;
            message?: string;
          };

          if (msg.type === 'ready') {
            if (msg.model) setLiveModelName(msg.model);
            setStatus('live');
            setStatusMessage('Study peer is listening — explain in your own words!');
          } else if (msg.type === 'audio' && msg.data && outputCtxRef.current) {
            setPeerSpeaking(true);
            const samples = base64Pcm24kToFloat32(msg.data);
            const ctx = outputCtxRef.current;
            const buffer = ctx.createBuffer(1, samples.length, 24000);
            buffer.copyToChannel(new Float32Array(samples), 0);
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);

            const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
            source.start(startAt);
            nextStartTimeRef.current = startAt + buffer.duration;
            activeSourcesRef.current.push(source);
            source.onended = () => {
              activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
              if (activeSourcesRef.current.length === 0) {
                setPeerSpeaking(false);
              }
            };
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendTurn('student', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendTurn('peer', msg.text);
          } else if (msg.type === 'interrupted') {
            activeSourcesRef.current.forEach((s) => {
              try {
                s.stop();
              } catch {
                // ignore
              }
            });
            activeSourcesRef.current = [];
            if (outputCtxRef.current) {
              nextStartTimeRef.current = outputCtxRef.current.currentTime;
            }
            setPeerSpeaking(false);
          } else if (msg.type === 'error') {
            setStatusMessage(
              msg.message ||
                'Voice stream paused — you can still type your explanation below for grading.'
            );
          }
        };

        ws.onerror = () => {
          if (!finishedRef.current) {
            setStatusMessage(
              'Voice link unavailable — use the typed defense box below and click Finish to score.'
            );
            setStatus('live');
          }
        };

        if (!navigator.mediaDevices?.getUserMedia) {
          setMicState('blocked');
          return;
        }

        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              channelCount: 1,
              sampleRate: 16000,
              echoCancellation: true,
              noiseSuppression: true,
            },
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;

          const inputCtx = new AudioCtx({ sampleRate: 16000 });
          if (inputCtx.state === 'suspended') {
            await inputCtx.resume().catch(() => undefined);
          }
          inputCtxRef.current = inputCtx;

          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          source.connect(processor);
          processor.connect(inputCtx.destination);

          processor.onaudioprocess = (e) => {
            const channelData = e.inputBuffer.getChannelData(0);
            if (micMutedRef.current) {
              setMicLevel(0);
              return;
            }
            let sumSq = 0;
            for (let i = 0; i < channelData.length; i += 1) {
              sumSq += channelData[i] * channelData[i];
            }
            const rms = Math.sqrt(sumSq / channelData.length);
            setMicLevel(Math.min(1, rms * 6));

            if (wsRef.current?.readyState === WebSocket.OPEN && rms > 0.002) {
              const base64 = downsampleTo16kInt16Base64(channelData, inputCtx.sampleRate);
              wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
            }
          };

          setMicState('active');
        } catch {
          setMicState('blocked');
        }
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setStatusMessage(
            err instanceof Error ? err.message : 'Unable to start Live Oral Defense.'
          );
        }
      }
    }

    void bootSession();

    return () => {
      cancelled = true;
      stopAudioAndSocket();
    };
  }, [getIdToken, subject, curriculumTopic, conceptTags, appendTurn, stopAudioAndSocket]);

  useEffect(() => {
    if (status !== 'live') return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void handleFinishDefense();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status, handleFinishDefense]);

  const handleToggleMute = () => {
    const nextMuted = !micMutedRef.current;
    micMutedRef.current = nextMuted;
    setMicState(nextMuted ? 'muted' : 'active');
  };

  const handleSendTypedReply = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = typedReply.trim();
    if (!clean) return;
    appendTurn('student', clean);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
    }
    setTypedReply('');
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const waveEnergy = peerSpeaking
    ? 0.72
    : micState === 'active'
    ? Math.max(0.18, micLevel)
    : 0.12;
  const ringSpokes = Array.from({ length: 36 }, (_, idx) => {
    const angle = (idx / 36) * Math.PI * 2;
    const harmonic = 0.5 + 0.5 * Math.sin(idx * 0.9 + secondsLeft * 1.4);
    const len = 5 + harmonic * waveEnergy * 18;
    const r1 = 52;
    const r2 = r1 + len;
    return {
      x1: 76 + Math.cos(angle) * r1,
      y1: 76 + Math.sin(angle) * r1,
      x2: 76 + Math.cos(angle) * r2,
      y2: 76 + Math.sin(angle) * r2,
    };
  });
  const timerProgress = (secondsLeft / 90) * (2 * Math.PI * 46);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Teach-It-Back 90-Second Live Oral Defense"
      className="fixed inset-0 z-50 bg-[#04060D]/80 backdrop-blur-xl flex items-center justify-center p-4"
    >
      <LiquidGlassSurface
        variant="modal"
        hoverTiltMax={1}
        className="max-w-2xl w-full p-6 sm:p-8 max-h-[92vh] overflow-y-auto text-slate-900 dark:text-slate-100"
      >
        <div className="space-y-5">
        {/* Top Bar */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0E6B76] dark:text-cyan-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Teach-It-Back · {liveModelName}</span>
              <span aria-hidden="true">·</span>
              <span>{subject}</span>
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {curriculumTopic}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Concepts seeded: {conceptTags.join(' · ')}
            </p>
          </div>

          <LiquidGlassSurface
            as="button"
            variant="secondary"
            onClick={() => {
              stopAudioAndSocket();
              onClose();
            }}
            aria-label="Close Oral Defense"
            className="p-2 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </LiquidGlassSurface>
        </div>

        {/* Iframe Microphone Hint */}
        <div className="px-4 py-3 rounded-2xl glass-subcard flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
            {micState === 'active' ? (
              <>
                <Mic className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                <span>Microphone live (16kHz PCM streaming)</span>
              </>
            ) : micState === 'muted' ? (
              <>
                <MicOff className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                <span>Microphone muted — unmute or type below</span>
              </>
            ) : micState === 'blocked' ? (
              <>
                <MicOff className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                <span>
                  Preview frame blocked microphone access — open in a new tab or type your defense below.
                </span>
              </>
            ) : (
              <>
                <Loader2 className="w-4 h-4 text-sky-500 dark:text-sky-400 animate-spin shrink-0" />
                <span>Requesting microphone access...</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {(micState === 'active' || micState === 'muted') && (
              <button
                type="button"
                onClick={handleToggleMute}
                className="px-3 py-1.5 rounded-full glass-pill-secondary text-xs cursor-pointer"
              >
                {micState === 'muted' ? 'Unmute Mic' : 'Mute Mic'}
              </button>
            )}
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-full border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-[#0E6B76] dark:text-sky-300 font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              <span>Open in new tab for mic</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Glowing Animated Radial Soundwave Visualizer around 90s Timer */}
        <div className="relative rounded-3xl bg-[#070C1A] border border-white/15 p-5 flex flex-col items-center justify-center space-y-3 overflow-hidden shadow-inner">
          <div
            aria-hidden="true"
            className={`absolute inset-0 pointer-events-none transition-opacity duration-300 ${
              peerSpeaking
                ? 'bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.22),transparent_65%)]'
                : micState === 'active'
                ? 'bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.2),transparent_65%)]'
                : 'bg-[radial-gradient(circle_at_center,rgba(14,107,118,0.16),transparent_65%)]'
            }`}
          />

          <div className="relative w-40 h-40 flex items-center justify-center">
            <svg
              viewBox="0 0 152 152"
              className="w-40 h-40"
              aria-hidden="true"
            >
              {/* Radial Soundwave Spokes */}
              {ringSpokes.map((sp, i) => (
                <line
                  key={i}
                  x1={sp.x1}
                  y1={sp.y1}
                  x2={sp.x2}
                  y2={sp.y2}
                  stroke={
                    peerSpeaking
                      ? '#38BDF8'
                      : micState === 'active'
                      ? '#34D399'
                      : '#475569'
                  }
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeOpacity={peerSpeaking || micState === 'active' ? 0.9 : 0.45}
                  className="transition-all duration-100"
                />
              ))}

              {/* Outer Countdown Ring */}
              <circle
                cx="76"
                cy="76"
                r="46"
                fill="rgba(15, 23, 42, 0.72)"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="3"
              />
              <circle
                cx="76"
                cy="76"
                r="46"
                fill="none"
                stroke={peerSpeaking ? '#38BDF8' : '#10B981'}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 46}
                strokeDashoffset={2 * Math.PI * 46 - timerProgress}
                transform="rotate(-90 76 76)"
                className="transition-all duration-500"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-2xl font-bold text-white tabular-nums tracking-tight">
                {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-sky-300/80 mt-0.5">
                {peerSpeaking ? 'Peer asking' : micState === 'active' ? 'Listening' : '90s timer'}
              </span>
            </div>
          </div>

          <p className="relative text-xs text-slate-200 flex items-center gap-1.5 text-center">
            {status === 'grading' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                <span>{statusMessage}</span>
              </>
            ) : peerSpeaking ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-sky-400" />
                <span>Study peer is asking a question (24kHz audio)...</span>
              </>
            ) : (
              <span>{statusMessage}</span>
            )}
          </p>
        </div>

        {/* Live Transcript Feed */}
        <div className="glass-subcard rounded-2xl p-4 h-44 overflow-y-auto space-y-2.5">
          {turns.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-10">
              Your curious study peer will ask 2–3 short &ldquo;why?&rdquo; questions here. Speak naturally or type below!
            </p>
          ) : (
            turns.map((turn, idx) => (
              <div
                key={idx}
                className={`text-xs leading-relaxed p-3 rounded-xl border ${
                  turn.speaker === 'peer'
                    ? 'bg-sky-500/10 border-sky-500/25 text-slate-900 dark:text-sky-100'
                    : 'bg-emerald-500/12 border-emerald-500/30 text-slate-900 dark:text-emerald-100 ml-6'
                }`}
              >
                <span className="font-semibold text-[11px] uppercase tracking-wider opacity-75 mr-2">
                  {turn.speaker === 'peer' ? 'Study Peer:' : 'You:'}
                </span>
                <span>{turn.text}</span>
              </div>
            ))
          )}
          <div ref={transcriptEndRef} />
        </div>

        {/* Typed Response Fallback */}
        <form onSubmit={handleSendTypedReply} className="flex items-center gap-2">
          <input
            type="text"
            maxLength={600}
            disabled={status === 'grading'}
            placeholder="Backup typed response (if mic is blocked or noisy)..."
            value={typedReply}
            onChange={(e) => setTypedReply(e.target.value)}
            className="flex-1 px-4 py-2.5 rounded-full glass-input text-xs"
          />
          <button
            type="submit"
            disabled={status === 'grading' || !typedReply.trim()}
            className="px-4 py-2.5 glass-pill-secondary text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>

        {status === 'error' && (
          <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
            {statusMessage}
          </div>
        )}

        {/* Finish & Score Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Scored with Decisions API · Mastered stars sync to My Constellation
          </span>
          <LiquidGlassSurface
            as="button"
            variant="primary"
            magnetic
            disabled={status === 'grading'}
            onClick={() => void handleFinishDefense()}
            className="px-5 py-2.5 text-xs cursor-pointer"
          >
            {status === 'grading' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Scoring Defense...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Finish &amp; Score Defense</span>
              </>
            )}
          </LiquidGlassSurface>
        </div>
        </div>
      </LiquidGlassSurface>
    </div>
  );
}
