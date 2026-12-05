import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  Compass,
  Copy,
  FileDown,
  Link2,
  Loader2,
  Maximize2,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  cosineSimilarity,
  refreshKnowledgeNode,
  type GoalDoc,
  type KnowledgeNodeDoc,
} from '../lib/sprint2Storage';
import {
  syncAchievementsToVerifiedPassports,
  type CircleProjectDoc,
} from '../lib/sprint3Storage';
import {
  updateAchievementProofArtifact,
  type AchievementRecord,
} from '../lib/studyStorage';
import { ProofCrestSvg } from './ProofCrestSvg';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { ScrollProgressBar, ScrollReveal } from './ScrollReveal';

interface ConstellationViewProps {
  onGoToStudyProof: () => void;
  onOpenVerifyHash?: (hash: string) => void;
}

interface PositionedNode {
  node: KnowledgeNodeDoc;
  x: number;
  y: number;
  needsRefresh: boolean;
  daysAgo: number;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function computeStarLayout(
  nodes: KnowledgeNodeDoc[],
  previewDimOlder: boolean
): PositionedNode[] {
  if (nodes.length === 0) return [];

  const width = 760;
  const height = 480;
  const cx = width / 2;
  const cy = height / 2;

  const domains = Array.from(new Set(nodes.map((n) => n.domain))).sort();
  const now = Date.now();

  const coords = nodes.map((node, idx) => {
    const domainIndex = Math.max(0, domains.indexOf(node.domain));
    const domainAngle = (domainIndex / Math.max(1, domains.length)) * Math.PI * 2 - Math.PI / 2;
    const domainCenterX = cx + Math.cos(domainAngle) * (domains.length > 1 ? 140 : 0);
    const domainCenterY = cy + Math.sin(domainAngle) * (domains.length > 1 ? 105 : 0);
    const localAngle = idx * 2.3999632;
    const localRadius = 42 + (idx % 4) * 28;
    return {
      x: domainCenterX + Math.cos(localAngle) * localRadius,
      y: domainCenterY + Math.sin(localAngle) * localRadius,
    };
  });

  const idToIndex = new Map(nodes.map((n, i) => [n.id, i]));

  for (let iter = 0; iter < 50; iter += 1) {
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const dx = coords[j].x - coords[i].x;
        const dy = coords[j].y - coords[i].y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const minDist = 105;
        if (dist < minDist) {
          const push = ((minDist - dist) / minDist) * 6;
          const ux = dx / dist;
          const uy = dy / dist;
          coords[i].x -= ux * push;
          coords[i].y -= uy * push;
          coords[j].x += ux * push;
          coords[j].y += uy * push;
        }
      }
    }

    for (let i = 0; i < nodes.length; i += 1) {
      for (const peerId of nodes[i].connected_node_ids ?? []) {
        const j = idToIndex.get(peerId);
        if (j === undefined || j <= i) continue;
        const dx = coords[j].x - coords[i].x;
        const dy = coords[j].y - coords[i].y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const target = 115;
        const pull = (dist - target) * 0.04;
        const ux = dx / dist;
        const uy = dy / dist;
        coords[i].x += ux * pull;
        coords[i].y += uy * pull;
        coords[j].x -= ux * pull;
        coords[j].y -= uy * pull;
      }
    }

    for (let i = 0; i < nodes.length; i += 1) {
      coords[i].x += (cx - coords[i].x) * 0.02;
      coords[i].y += (cy - coords[i].y) * 0.02;
      coords[i].x = Math.max(70, Math.min(width - 70, coords[i].x));
      coords[i].y = Math.max(55, Math.min(height - 55, coords[i].y));
    }
  }

  return nodes.map((node, i) => {
    const verifiedMs = node.last_verified_at?.toMillis() ?? now;
    const ageMs = Math.max(0, now - verifiedMs);
    const daysAgo = Math.floor(ageMs / (24 * 60 * 60 * 1000));
    const isActuallyStale = ageMs > SEVEN_DAYS_MS;
    const simulatedStale = previewDimOlder && i % 3 === 1;
    return {
      node,
      x: coords[i].x,
      y: coords[i].y,
      needsRefresh: isActuallyStale || simulatedStale,
      daysAgo,
    };
  });
}

export function ConstellationView({
  onGoToStudyProof,
  onOpenVerifyHash,
}: ConstellationViewProps) {
  const { user, profile, getIdToken } = useAuth();
  const [nodes, setNodes] = useState<KnowledgeNodeDoc[]>([]);
  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [goals, setGoals] = useState<GoalDoc[]>([]);
  const [circleProjects, setCircleProjects] = useState<CircleProjectDoc[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [passportOpen, setPassportOpen] = useState(false);
  const passportScrollRef = useRef<HTMLDivElement | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [mintingAchId, setMintingAchId] = useState<string | null>(null);
  const [drawerNotice, setDrawerNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewRefreshState, setPreviewRefreshState] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const [recallNote, setRecallNote] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshSuccess, setRefreshSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'knowledge_nodes'), where('owner_id', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<KnowledgeNodeDoc, 'id'>) }))
          .sort(
            (a, b) =>
              (b.last_verified_at?.toMillis() ?? 0) - (a.last_verified_at?.toMillis() ?? 0)
          );
        setNodes(list);
        setLoading(false);
        setSelectedId((prev) => {
          if (prev && list.some((n) => n.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'knowledge_nodes')
    );

    const achQuery = query(collection(db, 'achievements'), where('owner_id', '==', user.uid));
    const unsubAch = onSnapshot(
      achQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AchievementRecord, 'id'>) }))
          .sort((a, b) => (b.issued_at?.toMillis() ?? 0) - (a.issued_at?.toMillis() ?? 0));
        setAchievements(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'achievements')
    );

    const unsubGoals = onSnapshot(
      query(collection(db, 'goals'), where('owner_id', '==', user.uid)),
      (snap) => {
        setGoals(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GoalDoc, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'goals')
    );

    const unsubProjects = onSnapshot(
      query(collection(db, 'projects'), where('owner_id', '==', user.uid)),
      (snap) => {
        setCircleProjects(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CircleProjectDoc, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'projects')
    );

    return () => {
      unsub();
      unsubAch();
      unsubGoals();
      unsubProjects();
    };
  }, [user]);

  const positioned = useMemo(
    () => computeStarLayout(nodes, previewRefreshState),
    [nodes, previewRefreshState]
  );

  const posById = useMemo(
    () => new Map(positioned.map((p) => [p.node.id, p])),
    [positioned]
  );

  const edges = useMemo(() => {
    const pairs: Array<{ a: PositionedNode; b: PositionedNode; similarity: number }> = [];
    const seen = new Set<string>();
    for (const item of positioned) {
      for (const peerId of item.node.connected_node_ids ?? []) {
        const peer = posById.get(peerId);
        if (!peer) continue;
        const key = [item.node.id, peer.node.id].sort().join('::');
        if (seen.has(key)) continue;
        seen.add(key);
        const sim = cosineSimilarity(
          item.node.embedding_vector ?? [],
          peer.node.embedding_vector ?? []
        );
        pairs.push({ a: item, b: peer, similarity: sim });
      }
    }
    return pairs;
  }, [positioned, posById]);

  const selectedItem = selectedId ? posById.get(selectedId) ?? null : null;
  const freshCount = positioned.filter((p) => !p.needsRefresh).length;
  const refreshNeededCount = positioned.filter((p) => p.needsRefresh).length;

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    setZoom((z) => Math.max(0.65, Math.min(2.2, Number((z + delta).toFixed(2)))));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-star-node="true"]')) return;
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    setPan({
      x: draggingRef.current.origX + (e.clientX - draggingRef.current.startX),
      y: draggingRef.current.origY + (e.clientY - draggingRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
  };

  const handleCompleteRefresh = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || recallNote.trim().length < 8) return;
    setRefreshing(true);
    setRefreshSuccess(null);
    try {
      await refreshKnowledgeNode(selectedItem.node.id);
      setRecallNote('');
      setRefreshSuccess(`Refreshed "${selectedItem.node.concept_label}" — star restored to full brightness.`);
    } finally {
      setRefreshing(false);
    }
  };

  const handleMintCrest = async (ach: AchievementRecord) => {
    setMintingAchId(ach.id);
    setDrawerNotice(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/achievements/mint-badge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          achievement_id: ach.id,
          title: ach.title,
          subject: ach.subject,
          concept_tags: ach.concept_tags,
          verification_level: ach.verification_level,
          quiz_score: ach.quiz_score,
          recovery_used: ach.recovery_used,
        }),
      });
      const data = (await resp.json()) as {
        proof_artifact_svg?: string;
        cryptographic_hash?: string;
        badge_error?: string;
      };
      if (data.proof_artifact_svg && data.cryptographic_hash) {
        await updateAchievementProofArtifact({
          achievementId: ach.id,
          proofArtifactSvg: data.proof_artifact_svg,
          cryptographicHash: data.cryptographic_hash,
          achievement: ach,
        });
      } else if (data.badge_error) {
        setDrawerNotice(data.badge_error);
      }
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Unable to generate Proof Artifact crest.');
    } finally {
      setMintingAchId(null);
    }
  };

  const totalForkRipples = useMemo(
    () =>
      circleProjects.reduce((acc, p) => acc + (p.ripple_count ?? 0), 0) +
      goals.length,
    [circleProjects, goals.length]
  );

  const handleOpenGrowthPassport = () => {
    setPassportOpen(true);
    if (achievements.length > 0) {
      void syncAchievementsToVerifiedPassports(achievements);
    }
  };

  const handleCopyVerifyLink = async (hash: string) => {
    const url = `${window.location.origin}/verify/${hash}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedHash(hash);
      window.setTimeout(() => setCopiedHash(null), 2200);
    } catch {
      // Clipboard blocked in some contexts
    }
  };

  return (
    <div className="space-y-6">
      {/* Constellation Header */}
      <LiquidGlassSurface variant="card" hoverTiltMax={1.5} className="p-6 print-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              My Knowledge Constellation
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 font-mono tabular-nums">
              {nodes.length} verified star{nodes.length === 1 ? '' : 's'} ·{' '}
              {edges.length} semantic link{edges.length === 1 ? '' : 's'} ·{' '}
              {freshCount} bright · {refreshNeededCount} needing refresh
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LiquidGlassSurface
              as="button"
              variant="primary"
              magnetic
              onClick={handleOpenGrowthPassport}
              className="px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Export Growth Passport</span>
            </LiquidGlassSurface>

            <LiquidGlassSurface
              as="button"
              variant="secondary"
              magnetic
              onClick={() => setDrawerOpen(true)}
              className="px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
            >
              <Award className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
              <span>Proof Artifacts Drawer ({achievements.length})</span>
            </LiquidGlassSurface>

            <button
              type="button"
              onClick={() => setPreviewRefreshState((v) => !v)}
              className={`px-3.5 py-2 rounded-full border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                previewRefreshState
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'liquid-glass-sub text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.1]'
              }`}
            >
              {previewRefreshState ? 'Previewing Refresh Reminders' : 'Preview Spaced-Repetition Dimming'}
            </button>
          </div>
        </div>
      </LiquidGlassSurface>

      {/* Main Split: Deep Observatory Canvas + Concept Details Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-[#060914]/92 backdrop-blur-2xl border border-slate-800 dark:border-white/15 rounded-[28px] overflow-hidden flex flex-col shadow-[0_24px_60px_rgba(2,6,23,0.5),inset_0_1px_0_rgba(255,255,255,0.2)]">
          {/* Observatory Toolbar */}
          <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_#38BDF8]" aria-hidden="true" />
                <span>Recently Mastered</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-500 border border-dashed border-amber-400" aria-hidden="true" />
                <span>Needs 2-Min Refresh</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 border border-white/10 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[11px] text-slate-300 w-11 text-center tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 border border-white/10 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Reset zoom and pan"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="p-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 border border-white/10 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Interactive SVG Constellation Canvas */}
          <div className="relative flex-1 min-h-[440px]">
            {loading ? (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
                Mapping your verified concepts...
              </div>
            ) : nodes.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center space-y-4">
                <Sparkles className="w-9 h-9 text-sky-400/80" />
                <div className="space-y-1.5 max-w-md">
                  <p className="text-base font-bold text-white">
                    Your Knowledge Constellation is ready for its first stars
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Pass a Study Proof quiz to embed each mastered concept with Gemini Embedding 2. Closely related concepts automatically connect into constellation lines.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onGoToStudyProof}
                  className="px-4 py-2.5 glass-pill-primary text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Go to Study Proof Studio</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <svg
                viewBox="0 0 760 480"
                onWheel={handleWheel}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-[460px] select-none cursor-grab active:cursor-grabbing"
              >
                <defs>
                  <radialGradient id="starGlowTeal" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.65" />
                    <stop offset="60%" stopColor="#0EA5E9" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Observatory reticle rings */}
                <g opacity="0.16" stroke="#94A3B8" fill="none" strokeWidth="1">
                  <circle cx="380" cy="240" r="110" strokeDasharray="3 5" />
                  <circle cx="380" cy="240" r="205" strokeDasharray="3 5" />
                  <line x1="380" y1="20" x2="380" y2="460" strokeDasharray="2 6" />
                  <line x1="40" y1="240" x2="720" y2="240" strokeDasharray="2 6" />
                </g>

                {/* Zoomable & Pannable Starfield Group */}
                <g
                  transform={`translate(${380 + pan.x}, ${240 + pan.y}) scale(${zoom}) translate(-380, -240)`}
                >
                  {edges.map(({ a, b, similarity }) => {
                    const isHighlighted =
                      selectedId === a.node.id || selectedId === b.node.id;
                    return (
                      <line
                        key={`${a.node.id}-${b.node.id}`}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={isHighlighted ? '#38BDF8' : '#334155'}
                        strokeWidth={isHighlighted ? 2 : 1.25}
                        strokeOpacity={isHighlighted ? 0.92 : 0.75}
                      >
                        <title>{`Cosine similarity: ${(similarity * 100).toFixed(0)}%`}</title>
                      </line>
                    );
                  })}

                  {positioned.map(({ node, x, y, needsRefresh }) => {
                    const isSelected = selectedId === node.id;
                    return (
                      <g
                        key={node.id}
                        data-star-node="true"
                        transform={`translate(${x}, ${y})`}
                        onClick={() => {
                          setSelectedId(node.id);
                          setRefreshSuccess(null);
                        }}
                        className="cursor-pointer"
                      >
                        {/* Gently pulsing halo for verified stars */}
                        {!needsRefresh ? (
                          <circle
                            r={isSelected ? 28 : 22}
                            fill="url(#starGlowTeal)"
                            className="observatory-star-pulse"
                          />
                        ) : (
                          <circle
                            r={isSelected ? 18 : 14}
                            fill="none"
                            stroke="#F59E0B"
                            strokeOpacity="0.5"
                            strokeDasharray="3 3"
                            strokeWidth="1.25"
                          />
                        )}

                        {isSelected && (
                          <circle
                            r="13"
                            fill="none"
                            stroke="#F8FAFC"
                            strokeWidth="1.5"
                            strokeOpacity="0.9"
                          />
                        )}

                        <circle
                          r={isSelected ? 7.5 : 6}
                          fill={needsRefresh ? '#94A3B8' : '#0EA5E9'}
                          fillOpacity={needsRefresh ? 0.55 : 1}
                          stroke={needsRefresh ? '#F59E0B' : '#E0F2FE'}
                          strokeWidth="1.5"
                        />

                        <text
                          y="20"
                          textAnchor="middle"
                          fill={needsRefresh ? '#94A3B8' : '#F1F5F9'}
                          fontSize="11"
                          fontWeight={isSelected ? '600' : '500'}
                          opacity={needsRefresh && !isSelected ? 0.75 : 1}
                        >
                          {node.concept_label.length > 22
                            ? `${node.concept_label.slice(0, 20)}…`
                            : node.concept_label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            )}
          </div>
        </div>

        {/* Selected Star Side Panel */}
        <LiquidGlassSurface
          variant="card"
          hoverTiltMax={2}
          className="lg:col-span-4 p-6"
          contentClassName="flex flex-col justify-between"
        >
          <div className="flex flex-col justify-between h-full space-y-6">
          {!selectedItem ? (
            <div className="my-auto text-center space-y-2 py-8">
              <Compass className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Select any star
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click a star in your constellation to inspect its mastery details, linked concepts, or complete a 2-minute refresh.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#0E6B76] dark:text-sky-400">
                    {selectedItem.node.domain}
                  </span>
                  <span
                    className={`font-semibold ${
                      selectedItem.needsRefresh
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {selectedItem.needsRefresh ? 'Needs 2-Min Refresh' : 'Freshly Mastered'}
                  </span>
                </div>

                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {selectedItem.node.concept_label}
                  </h2>
                  <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    Mastery {Math.round(selectedItem.node.mastery_score * 100)}% · Verified{' '}
                    {selectedItem.daysAgo === 0
                      ? 'today'
                      : `${selectedItem.daysAgo} day${selectedItem.daysAgo === 1 ? '' : 's'} ago`}
                  </p>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed glass-subcard rounded-2xl p-3.5">
                  {selectedItem.node.summary}
                </p>

                {/* Semantic Links */}
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[#0E6B76] dark:text-sky-400" />
                    <span>Connected Concepts (Similarity &gt; 0.78)</span>
                  </p>
                  {(selectedItem.node.connected_node_ids ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No cross-links above 0.78 similarity yet. Complete more Study Proof quizzes to grow links.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedItem.node.connected_node_ids.map((peerId) => {
                        const peer = posById.get(peerId);
                        if (!peer) return null;
                        return (
                          <button
                            key={peerId}
                            type="button"
                            onClick={() => {
                              setSelectedId(peerId);
                              setRefreshSuccess(null);
                            }}
                            className="px-3 py-1 rounded-full glass-subcard hover:bg-white dark:hover:bg-white/[0.12] text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
                          >
                            {peer.node.concept_label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* 2-Minute Recall Refresh */}
              <form
                onSubmit={handleCompleteRefresh}
                className="pt-4 border-t border-slate-200/70 dark:border-white/10 space-y-3"
              >
                <label
                  htmlFor="refresh-recall"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  2-Minute Refresh Check
                </label>
                <textarea
                  id="refresh-recall"
                  rows={2}
                  placeholder={`Recall one key idea about "${selectedItem.node.concept_label}" in your own words...`}
                  value={recallNote}
                  onChange={(e) => setRecallNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-input text-xs"
                />
                {refreshSuccess && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{refreshSuccess}</span>
                  </p>
                )}
                <LiquidGlassSurface
                  as="button"
                  type="submit"
                  variant="primary"
                  magnetic
                  disabled={refreshing || recallNote.trim().length < 8}
                  className="w-full py-2.5 px-4 text-xs cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{refreshing ? 'Refreshing...' : 'Complete 2-Min Refresh'}</span>
                </LiquidGlassSurface>
              </form>
            </>
          )}
          </div>
        </LiquidGlassSurface>
      </div>

      {/* Bespoke Proof Artifacts Drawer with Collectible Shimmer Crest Frames */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Proof Artifacts Drawer"
          className="fixed inset-0 z-50 bg-[#04060D]/80 backdrop-blur-xl flex justify-end"
        >
          <div className="w-full max-w-md glass-modal liquid-specular-rim h-full border-l border-slate-200/80 dark:border-white/15 flex flex-col text-slate-900 dark:text-slate-100">
            <div className="p-6 border-b border-slate-200/70 dark:border-white/10 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Proof Artifacts · Custom SVG Crests</span>
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  Verifiable Crest Collection
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Each crest carries a SHA-256 proof hash tied to your milestone record.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close Proof Artifacts Drawer"
                className="p-2 rounded-full glass-subcard text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {drawerNotice && (
              <div className="mx-6 mt-4 p-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-200">
                {drawerNotice}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {achievements.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Award className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-white">
                    No Proof Artifacts minted yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pass a Study Proof quiz or 90s Live Oral Defense to mint your first bespoke crest.
                  </p>
                </div>
              ) : (
                achievements.map((ach) => {
                  const isParent = ach.verification_level === 'parent';
                  return (
                    <div
                      key={ach.id}
                      className="p-4 rounded-2xl glass-subcard flex items-start gap-4"
                    >
                      <div className="shimmer-crest-frame shrink-0">
                        <ProofCrestSvg
                          svgMarkup={ach.proof_artifact_svg}
                          title={ach.title}
                          isParentVerified={isParent}
                          className="w-16 h-16 rounded-[14px] bg-[#070C1A] shrink-0 overflow-hidden"
                          iconClassName="w-7 h-7"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[11px] font-semibold ${
                              isParent
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-[#0E6B76] dark:text-sky-400'
                            }`}
                          >
                            {isParent ? 'Parent-Verified' : 'Demonstrated'}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {ach.quiz_score}%
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {ach.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300">{ach.subject}</p>
                        <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          SHA-256: {ach.cryptographic_hash}
                        </p>

                        {!ach.proof_artifact_svg && (
                          <button
                            type="button"
                            disabled={mintingAchId === ach.id}
                            onClick={() => void handleMintCrest(ach)}
                            className="mt-2 px-3 py-1 glass-pill-primary text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            {mintingAchId === ach.id ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Minting crest...</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3 h-3" />
                                <span>Mint Crest</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable / Verifiable Growth Passport Modal */}
      {passportOpen && (
        <div
          ref={passportScrollRef}
          role="dialog"
          aria-modal="true"
          aria-label="Verifiable Growth Passport"
          className="fixed inset-0 z-50 bg-[#04060D]/80 backdrop-blur-xl flex items-center justify-center p-4 overflow-y-auto print-passport-surface"
        >
          <ScrollProgressBar containerRef={passportScrollRef} />
          <div className="w-full max-w-3xl glass-modal liquid-specular-rim print:bg-white print:text-slate-900 rounded-[28px] overflow-hidden my-auto text-slate-900 dark:text-slate-100">
            {/* Modal Controls (hidden on print) */}
            <div className="px-6 py-4 glass-subcard border-b border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 print-hidden">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0E6B76] dark:text-sky-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Portable Verifiable Growth Passport · Zero PII</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 glass-pill-primary text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save as PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPassportOpen(false)}
                  aria-label="Close Growth Passport"
                  className="p-2 rounded-full glass-subcard text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Passport Body */}
            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 print:border-slate-200 pb-5">
                <div>
                  <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-400 print:text-[#0E6B76]">
                    ProofCraft Growth Passport · Ages {profile?.age_band === '16-17' ? '16–17' : '14–15'}
                  </p>
                  <h2 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white print:text-slate-900">
                    {profile?.display_handle || 'Learner'}’s Verified Learning Portfolio
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600 mt-1">
                    Issued {new Date().toISOString().slice(0, 10)} · Each milestone hash verifies publicly at /verify/:hash without exposing personal details.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center shrink-0">
                  <div className="px-3 py-2 rounded-2xl glass-subcard print:bg-slate-50 print:border-slate-200">
                    <p className="font-mono text-lg font-bold text-[#0E6B76] dark:text-sky-400 print:text-[#0E6B76] tabular-nums">{achievements.length}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 print:text-slate-600">Milestones</p>
                  </div>
                  <div className="px-3 py-2 rounded-2xl glass-subcard print:bg-slate-50 print:border-slate-200">
                    <p className="font-mono text-lg font-bold text-amber-600 dark:text-amber-400 print:text-amber-700 tabular-nums">{totalForkRipples}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 print:text-slate-600">Fork Ripples</p>
                  </div>
                  <div className="px-3 py-2 rounded-2xl glass-subcard print:bg-slate-50 print:border-slate-200">
                    <p className="font-mono text-lg font-bold text-slate-900 dark:text-white print:text-slate-900 tabular-nums">{nodes.length}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 print:text-slate-600">Concept Stars</p>
                  </div>
                </div>
              </div>

              {/* Verified Milestones & Bespoke SVG Proof Artifacts */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white print:text-slate-900">
                  Verified Milestones &amp; Custom SVG Proof Artifacts
                </h3>
                {achievements.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    Complete a Study Proof quiz or 90s Live Oral Defense to mint your first verified Proof Artifact.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {achievements.map((ach, idx) => {
                      const isParent = ach.verification_level === 'parent';
                      return (
                        <ScrollReveal
                          key={ach.id}
                          delay={(idx % 4) * 0.05}
                          yOffset={18}
                          amount={0.1}
                        >
                        <div
                          className="p-4 rounded-2xl glass-subcard print:bg-slate-50 print:border-slate-200 flex items-start gap-3.5 h-full"
                        >
                          <div className="shimmer-crest-frame shrink-0">
                            <ProofCrestSvg
                              svgMarkup={ach.proof_artifact_svg}
                              title={ach.title}
                              isParentVerified={isParent}
                              className="w-16 h-16 rounded-[14px] bg-[#070C1A] shrink-0 overflow-hidden"
                              iconClassName="w-6 h-6"
                            />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span
                                className={`font-semibold ${
                                  isParent
                                    ? 'text-amber-700 dark:text-amber-300 print:text-amber-700'
                                    : 'text-[#0E6B76] dark:text-sky-400 print:text-[#0E6B76]'
                                }`}
                              >
                                {isParent ? 'Parent-Verified' : 'AI-Demonstrated'}
                              </span>
                              <span className="font-mono text-slate-500 dark:text-slate-400 print:text-slate-600 tabular-nums">
                                {ach.quiz_score}%
                              </span>
                            </div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white print:text-slate-900 truncate">
                              {ach.title}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                              {ach.subject}
                            </p>
                            <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 print:text-slate-500 truncate">
                              SHA-256: {ach.cryptographic_hash}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 pt-1 print-hidden">
                              {onOpenVerifyHash && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPassportOpen(false);
                                    onOpenVerifyHash(ach.cryptographic_hash);
                                  }}
                                  className="text-[11px] font-semibold text-[#0E6B76] dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <ArrowUpRight className="w-3 h-3" />
                                  <span>Verify Hash Publicly</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleCopyVerifyLink(ach.cryptographic_hash)}
                                className="text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{copiedHash === ach.cryptographic_hash ? 'Copied!' : 'Copy /verify Link'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                        </ScrollReveal>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Forked Projects & Circle Builds */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200/70 dark:border-white/10 print:border-slate-200">
                <div>
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 print:text-slate-800 mb-2">
                    Forked Learning Paths ({goals.length})
                  </h3>
                  {goals.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No forked paths yet.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 print:text-slate-700">
                      {goals.slice(0, 5).map((g) => (
                        <li key={g.id} className="truncate">
                          · {g.title} ({g.milestones.filter((m) => m.completed).length}/{g.milestones.length} steps)
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 print:text-slate-800 mb-2">
                    Moderated Circle Projects ({circleProjects.filter((p) => p.moderation_state === 'approved').length})
                  </h3>
                  {circleProjects.filter((p) => p.moderation_state === 'approved').length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No circle updates shared yet.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 print:text-slate-700">
                      {circleProjects
                        .filter((p) => p.moderation_state === 'approved')
                        .slice(0, 5)
                        .map((p) => (
                          <li key={p.id} className="truncate">
                            · {p.title} ({p.ripple_count} ripples)
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
