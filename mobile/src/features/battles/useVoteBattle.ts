import { Alert } from 'react-native';
import { useMutation, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { BattleCard, BattleSide } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { applyVote } from './battleMath';

/** Apply `fn` to a battle wherever it's cached (detail + any list). Returns a rollback. */
export function updateBattleEverywhere(qc: QueryClient, id: string, fn: (b: BattleCard) => BattleCard) {
  const snapshots: Array<[readonly unknown[], unknown]> = [];
  for (const [key, data] of qc.getQueriesData<BattleCard | null>({ queryKey: ['battle', id] })) {
    snapshots.push([key, data]);
    if (data) qc.setQueryData(key, fn(data));
  }
  for (const prefix of ['battles', 'userBattles']) {
    for (const [key, data] of qc.getQueriesData<InfiniteData<BattleCard[]>>({ queryKey: [prefix] })) {
      if (!data) continue;
      snapshots.push([key, data]);
      qc.setQueryData(key, { ...data, pages: data.pages.map((p) => p.map((b) => (b.id === id ? fn(b) : b))) });
    }
  }
  return () => snapshots.forEach(([key, data]) => qc.setQueryData(key, data));
}

export function useVoteBattle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ battle, side }: { battle: BattleCard; side: BattleSide }) => api.voteBattle(battle.id, side),
    onMutate: ({ battle, side }) => {
      haptics.medium();
      return { rollback: updateBattleEverywhere(qc, battle.id, (b) => applyVote(b, side)) };
    },
    onSuccess: (res, { battle, side }) => {
      track('battle_vote', { side, changed: !!battle.my_vote });
      updateBattleEverywhere(qc, battle.id, (b) => ({
        ...b,
        votes_a: res.votes_a,
        votes_b: res.votes_b,
        total_votes: res.votes_a + res.votes_b,
        votes_visible: true,
        my_vote: res.my_vote,
      }));
    },
    onError: (e, _v, ctx) => {
      ctx?.rollback();
      haptics.error();
      Alert.alert("Couldn't vote", errorMessage(e));
    },
  });
}
