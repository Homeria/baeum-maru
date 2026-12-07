import { useEffect, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { CourseLotteryResponse } from "../../../api/generated/CourseLotteryResponse";
import type { EntrantResponse } from "../../../api/generated/EntrantResponse";
import { closeSelection, getLottery, runLottery } from "./api";
import {
  SHUFFLE_INTERVAL_MS,
  drawPool,
  needsShuffle,
  shuffled,
} from "./selectionData";

interface BoardState {
  courseId: number;
  shown: readonly EntrantResponse[] | null;
  asking: "redraw" | "close" | null;
  error: string | null;
  lastDrawnAt: Date | null;
}

function emptyBoardState(courseId: number): BoardState {
  return {
    courseId,
    shown: null,
    asking: null,
    error: null,
    lastDrawnAt: null,
  };
}

/**
 * 강좌 하나의 추첨 조회, 섞기 타이머, 추첨·마감 변이와 확인 창 상태.
 *
 * 강좌를 바꿀 때 화면 전체가 깜빡이지 않도록 `keepPreviousData`로 이전 데이터를 잠시 유지하고,
 * 강좌별 로컬 상태(섞기·확인 창·오류·추첨 시각)는 새 `courseId`에 맞춰 즉시 비운다.
 */
export function useLotteryBoard(
  termId: number,
  courseId: number,
  onShufflingChange?: (shuffling: boolean) => void,
) {
  const queryClient = useQueryClient();
  const lottery = useQuery({
    queryKey: ["lottery", courseId],
    queryFn: () => getLottery(courseId),
    placeholderData: keepPreviousData,
  });
  const [boardState, setBoardState] = useState<BoardState>(() =>
    emptyBoardState(courseId),
  );
  const currentState =
    boardState.courseId === courseId ? boardState : emptyBoardState(courseId);
  const { shown, asking, error, lastDrawnAt } = currentState;
  const shuffling = shown !== null;
  const switching = lottery.isPlaceholderData;

  const updateState = (
    updater: (prev: BoardState) => Partial<Omit<BoardState, "courseId">>,
  ) => {
    setBoardState((prev) => {
      const base =
        prev.courseId === courseId ? prev : emptyBoardState(courseId);
      return { ...base, ...updater(base) };
    });
  };

  const setAsking = (next: "redraw" | "close" | null) =>
    updateState(() => ({ asking: next }));

  useEffect(() => {
    onShufflingChange?.(shuffling);
  }, [shuffling, onShufflingChange]);

  useEffect(() => {
    if (!shuffling) {
      return;
    }
    const timer = setInterval(() => {
      setBoardState((prev) => {
        if (prev.courseId !== courseId || !prev.shown) {
          return prev;
        }
        return { ...prev, shown: shuffled(prev.shown) };
      });
    }, SHUFFLE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [shuffling, courseId]);

  const afterChange = () => {
    void queryClient.invalidateQueries({
      queryKey: ["course-statuses", termId],
    });
    void queryClient.invalidateQueries({ queryKey: ["applications"] });
  };

  const draw = useMutation({
    mutationFn: () => runLottery(courseId),
    onSuccess: (result) => {
      queryClient.setQueryData(["lottery", courseId], result);
      updateState(() => ({
        shown: null,
        asking: null,
        lastDrawnAt: new Date(),
      }));
      afterChange();
    },
    onError: (failure) => {
      updateState(() => ({
        shown: null,
        asking: null,
        error: failure.message,
      }));
      void queryClient.invalidateQueries({ queryKey: ["lottery", courseId] });
    },
  });

  const close = useMutation({
    mutationFn: () => closeSelection(courseId),
    onSuccess: () => {
      updateState(() => ({ asking: null }));
      void queryClient.invalidateQueries({ queryKey: ["lottery", courseId] });
      afterChange();
    },
    onError: (failure) => {
      updateState(() => ({
        asking: null,
        error: failure.message,
      }));
    },
  });

  /** 시작: 지금 순서부터 섞기 시작한다. 섞을 까닭이 없으면 바로 뽑는다. */
  const start = (current: CourseLotteryResponse) => {
    updateState(() => ({ error: null, lastDrawnAt: null }));
    if (needsShuffle(current)) {
      updateState(() => ({ shown: shuffled(drawPool(current.entrants)) }));
    } else {
      draw.mutate();
    }
  };

  return {
    lottery,
    shown,
    shuffling,
    switching,
    asking,
    setAsking,
    error,
    lastDrawnAt,
    draw,
    close,
    start,
  };
}
