import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { POSSIBILITY_DECK_CARDS } from '../data/possibilityDeck';

export type StructuredReactionType = 'learned' | 'forked' | 'can_help' | 'inspired';

export interface DiscoverProjectDoc {
  project_id: string;
  visibility: 'catalog';
  title: string;
  creator_handle: string;
  age_band: '14-15' | '16-17';
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  category: string;
  summary: string;
  offline_minutes: number;
  ripple_count: number;
  reaction_counts: {
    learned: number;
    forked: number;
    can_help: number;
    inspired: number;
  };
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface GoalMilestone {
  id: string;
  title: string;
  guidance: string;
  estimated_minutes: number;
  completed: boolean;
}

export interface GoalDoc {
  id: string;
  owner_id: string;
  title: string;
  category: string;
  forked_from_project_id: string;
  forked_from_title: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  tools_budget: string;
  coaching_note: string;
  milestones: GoalMilestone[];
  status: 'active' | 'completed';
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface KnowledgeNodeDoc {
  id: string;
  owner_id: string;
  concept_label: string;
  domain: string;
  summary: string;
  embedding_vector: number[];
  mastery_score: number;
  connected_node_ids: string[];
  last_verified_at?: Timestamp;
  created_at?: Timestamp;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function seedDiscoverProjectsIfNeeded(): Promise<void> {
  try {
    const firstCard = POSSIBILITY_DECK_CARDS[0];
    const probeSnap = await getDoc(doc(db, 'discover_projects', firstCard.project_id));
    if (probeSnap.exists()) {
      return;
    }
    await Promise.all(
      POSSIBILITY_DECK_CARDS.map(async (card) => {
        const ref = doc(db, 'discover_projects', card.project_id);
        const existing = await getDoc(ref);
        if (!existing.exists()) {
          await setDoc(ref, {
            project_id: card.project_id,
            visibility: 'catalog',
            title: card.title.slice(0, 140),
            creator_handle: card.creator_handle.slice(0, 60),
            age_band: card.age_band,
            difficulty: card.difficulty,
            category: card.category.slice(0, 60),
            summary: card.summary.slice(0, 500),
            offline_minutes: card.offline_minutes,
            ripple_count: 0,
            reaction_counts: {
              learned: 0,
              forked: 0,
              can_help: 0,
              inspired: 0,
            },
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          });
        }
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'discover_projects');
  }
}

export async function markDiscoveryViewed(params: {
  uid: string;
  projectId: string;
  currentViewedIds: string[];
}): Promise<string[]> {
  const dateKey = getTodayDateKey();
  const progressId = sanitizeId(`${params.uid}_${dateKey}`);
  const path = `discover_progress/${progressId}`;

  if (params.currentViewedIds.includes(params.projectId) || params.currentViewedIds.length >= 12) {
    return params.currentViewedIds;
  }

  const nextViewed = [...params.currentViewedIds, params.projectId].slice(0, 12);

  try {
    const ref = doc(db, 'discover_progress', progressId);
    const existingSnap = await getDocs(
      query(collection(db, 'discover_progress'), where('owner_id', '==', params.uid))
    );
    const existingDoc = existingSnap.docs.find((d) => d.id === progressId);
    if (!existingDoc) {
      await setDoc(ref, {
        owner_id: params.uid,
        date_key: dateKey,
        viewed_project_ids: nextViewed,
        updated_at: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        viewed_project_ids: nextViewed,
        updated_at: serverTimestamp(),
      });
    }
    return nextViewed;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordDiscoverReaction(params: {
  uid: string;
  project: DiscoverProjectDoc;
  reactionType: StructuredReactionType;
  incrementRipple: boolean;
}): Promise<void> {
  const reactionId = sanitizeId(`${params.uid}_${params.project.project_id}_${params.reactionType}`);
  const projectRef = doc(db, 'discover_projects', params.project.project_id);

  try {
    const reactionRef = doc(db, 'discover_reactions', reactionId);
    const existingReactions = await getDocs(
      query(collection(db, 'discover_reactions'), where('owner_id', '==', params.uid))
    );
    const alreadyReacted = existingReactions.docs.some((d) => d.id === reactionId);

    if (!alreadyReacted) {
      await setDoc(reactionRef, {
        owner_id: params.uid,
        project_id: params.project.project_id,
        reaction_type: params.reactionType,
        created_at: serverTimestamp(),
      });
    }

    if (!alreadyReacted || params.incrementRipple) {
      const freshProjectSnap = await getDoc(projectRef);
      const currentProject = (
        freshProjectSnap.exists() ? freshProjectSnap.data() : params.project
      ) as DiscoverProjectDoc;
      const currentCounts = currentProject.reaction_counts ?? params.project.reaction_counts;
      const currentRipple = currentProject.ripple_count ?? params.project.ripple_count;

      const nextCounts = {
        ...currentCounts,
        [params.reactionType]:
          (currentCounts[params.reactionType] ?? 0) +
          (alreadyReacted && !params.incrementRipple ? 0 : 1),
      };

      await updateDoc(projectRef, {
        ripple_count: params.incrementRipple ? currentRipple + 1 : currentRipple,
        reaction_counts: nextCounts,
        updated_at: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `discover_projects/${params.project.project_id}`);
  }
}

export async function saveForkedGoal(params: {
  goalId: string;
  uid: string;
  title: string;
  category: string;
  forked_from_project_id: string;
  forked_from_title: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  tools_budget: string;
  coaching_note: string;
  milestones: GoalMilestone[];
}): Promise<void> {
  const id = sanitizeId(params.goalId);
  const path = `goals/${id}`;

  try {
    await setDoc(doc(db, 'goals', id), {
      owner_id: params.uid,
      title: params.title.trim().slice(0, 140),
      category: params.category.trim().slice(0, 60),
      forked_from_project_id: sanitizeId(params.forked_from_project_id),
      forked_from_title: params.forked_from_title.trim().slice(0, 140),
      difficulty: params.difficulty,
      tools_budget: params.tools_budget.trim().slice(0, 200),
      coaching_note: params.coaching_note.trim().slice(0, 300),
      milestones: params.milestones.slice(0, 8).map((m, idx) => ({
        id: sanitizeId(m.id || `step_${idx + 1}`).slice(0, 40),
        title: m.title.trim().slice(0, 140),
        guidance: m.guidance.trim().slice(0, 350),
        estimated_minutes: m.estimated_minutes,
        completed: Boolean(m.completed),
      })),
      status: 'active',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleGoalMilestone(params: {
  goal: GoalDoc;
  milestoneId: string;
}): Promise<void> {
  const path = `goals/${params.goal.id}`;
  const updatedMilestones = params.goal.milestones.map((m) =>
    m.id === params.milestoneId ? { ...m, completed: !m.completed } : m
  );
  const allCompleted = updatedMilestones.every((m) => m.completed);

  try {
    await updateDoc(doc(db, 'goals', params.goal.id), {
      milestones: updatedMilestones,
      status: allCompleted ? 'completed' : 'active',
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  const len = Math.min(vecA.length, vecB.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export async function syncMasteredKnowledgeNodes(params: {
  uid: string;
  subject: string;
  masteryScore: number;
  embeddedConcepts: Array<{ label: string; summary: string; values: number[] }>;
}): Promise<{ createdOrUpdated: number; linksCreated: number }> {
  const existingQuery = query(
    collection(db, 'knowledge_nodes'),
    where('owner_id', '==', params.uid)
  );

  let existingNodes: KnowledgeNodeDoc[] = [];
  try {
    const snap = await getDocs(existingQuery);
    existingNodes = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<KnowledgeNodeDoc, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'knowledge_nodes');
  }

  let linksCreated = 0;
  const workingNodes = [...existingNodes];

  for (const item of params.embeddedConcepts) {
    const slug = item.label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 48);
    const nodeId = sanitizeId(`node_${params.uid.slice(0, 8)}_${slug || Date.now()}`);

    const relatedIds: string[] = [];
    for (const peer of workingNodes) {
      if (peer.id === nodeId) continue;
      const sim = cosineSimilarity(item.values, peer.embedding_vector ?? []);
      if (sim > 0.78) {
        relatedIds.push(peer.id);
      }
    }

    const boundedRelated = Array.from(new Set(relatedIds)).slice(0, 20);
    const existingMatch = workingNodes.find((n) => n.id === nodeId);

    try {
      if (existingMatch) {
        const mergedLinks = Array.from(
          new Set([...(existingMatch.connected_node_ids ?? []), ...boundedRelated])
        ).slice(0, 20);

        await updateDoc(doc(db, 'knowledge_nodes', nodeId), {
          summary: item.summary.slice(0, 400),
          embedding_vector: item.values.slice(0, 4096),
          mastery_score: Math.max(existingMatch.mastery_score, params.masteryScore),
          connected_node_ids: mergedLinks,
          last_verified_at: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'knowledge_nodes', nodeId), {
          owner_id: params.uid,
          concept_label: item.label.slice(0, 100),
          domain: params.subject.slice(0, 80),
          summary: item.summary.slice(0, 400),
          embedding_vector: item.values.slice(0, 4096),
          mastery_score: Math.max(0, Math.min(1, params.masteryScore)),
          connected_node_ids: boundedRelated,
          last_verified_at: serverTimestamp(),
          created_at: serverTimestamp(),
        });

        workingNodes.push({
          id: nodeId,
          owner_id: params.uid,
          concept_label: item.label.slice(0, 100),
          domain: params.subject.slice(0, 80),
          summary: item.summary.slice(0, 400),
          embedding_vector: item.values.slice(0, 4096),
          mastery_score: Math.max(0, Math.min(1, params.masteryScore)),
          connected_node_ids: boundedRelated,
        });
      }

      // Connect reciprocally on linked existing nodes
      for (const peerId of boundedRelated) {
        const peer = workingNodes.find((n) => n.id === peerId);
        if (peer && !peer.connected_node_ids.includes(nodeId)) {
          const nextPeerLinks = [...peer.connected_node_ids, nodeId].slice(0, 20);
          await updateDoc(doc(db, 'knowledge_nodes', peer.id), {
            connected_node_ids: nextPeerLinks,
          });
          peer.connected_node_ids = nextPeerLinks;
          linksCreated += 1;
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `knowledge_nodes/${nodeId}`);
    }
  }

  return {
    createdOrUpdated: params.embeddedConcepts.length,
    linksCreated,
  };
}

export async function refreshKnowledgeNode(nodeId: string): Promise<void> {
  const id = sanitizeId(nodeId);
  try {
    await updateDoc(doc(db, 'knowledge_nodes', id), {
      last_verified_at: serverTimestamp(),
      mastery_score: 1,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `knowledge_nodes/${id}`);
  }
}
