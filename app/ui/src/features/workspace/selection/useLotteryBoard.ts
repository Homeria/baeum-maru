import { useEffect, useRef, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { CourseLotteryResponse } from "../../../api/generated/CourseLotteryResponse";
import type { EntrantResponse } from "../../../api/generated/EntrantResponse";
import { useToast } from "../../../components/overlay/useToast";
import { closeSelection, getLottery, runLottery } from "./api";
import {
  SHUFFLE_INTERVAL_MS,
  drawPool,
  needsShuffle,
  shuffled,
} from "./selectionData";

const LOTTERY_DRAW_ERROR_PREFIX = "selection:draw:";
const LOTTERY_CLOSE_ERROR_PREFIX = "selection:close:";

function drawErrorKey(courseId: number): string {
  return `${LOTTERY_DRAW_ERROR_PREFIX}${courseId}`;
}

function closeErrorKey(courseId: number): string {
  return `${LOTTERY_CLOSE_ERROR_PREFIX}${courseId}`;
}

interface BoardState {
  courseId: number;
  shown: readonly EntrantResponse[] | null;
  asking: "redraw" | "close" | null;
  lastDrawnAt: Date | null;
}

function emptyBoardState(courseId: number): BoardState {
  return {
    courseId,
    shown: null,
    asking: null,
    lastDrawnAt: null,
  };
}

/**
 * 강좌 하나의 추첨 조회, 섞기 타이머, 추첨·마감 변이와 확인 창 상태.
 *
 * 강좌를 바꿀 때 화면 전체가 깜빡이지 않도록 `keepPreviousData`로 이전 데이터를 잠시 유지하고,
 * 보드가 열리거나 강좌가 바뀌면 다른 강좌의 추첨·마감 실패 토스트를 비운다(같은 강좌의 참관 전환은 유지).
 */
export function useLotteryBoard(
  termId: number,
  courseId: number,
  onShufflingChange?: (shuffling: boolean) => void,
) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const dismissByKeyPrefixRef = useRef(toast.dismissByKeyPrefix);
  const currentCourseIdRef = useRef(courseId);
  const mountedRef = useRef(true);

  useEffect(() => {
    dismissByKeyPrefixRef.current = toast.dismissByKeyPrefix;
    currentCourseIdRef.current = courseId;
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    dismissByKeyPrefixRef.current(
      LOTTERY_DRAW_ERROR_PREFIX,
      drawErrorKey(courseId),
    );
    dismissByKeyPrefixRef.current(
      LOTTERY_CLOSE_ERROR_PREFIX,
      closeErrorKey(courseId),
    );
  }, [courseId]);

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
  const { shown, asking, lastDrawnAt } = currentState;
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
    mutationFn: (targetCourseId: number) => runLottery(targetCourseId),
    onMutate: (targetCourseId) => {
      toast.dismissByKey(drawErrorKey(targetCourseId));
    },
    onSuccess: (result, targetCourseId) => {
      queryClient.setQueryData(["lottery", targetCourseId], result);
      if (mountedRef.current && currentCourseIdRef.current === targetCourseId) {
        updateState(() => ({
          shown: null,
          asking: null,
          lastDrawnAt: new Date(),
        }));
      }
      afterChange();
    },
    onError: (failure, targetCourseId) => {
      if (mountedRef.current && currentCourseIdRef.current === targetCourseId) {
        updateState(() => ({
          shown: null,
          asking: null,
        }));
        toast.error(
          { title: "추첨 실패", detail: failure.message },
          { dedupeKey: drawErrorKey(targetCourseId) },
        );
      }
      void queryClient.invalidateQueries({
        queryKey: ["lottery", targetCourseId],
      });
    },
  });

  const close = useMutation({
    mutationFn: (targetCourseId: number) => closeSelection(targetCourseId),
    onMutate: (targetCourseId) => {
      toast.dismissByKey(closeErrorKey(targetCourseId));
    },
    onSuccess: (_data, targetCourseId) => {
      if (mountedRef.current && currentCourseIdRef.current === targetCourseId) {
        updateState(() => ({ asking: null }));
      }
      void queryClient.invalidateQueries({
        queryKey: ["lottery", targetCourseId],
      });
      afterChange();
    },
    onError: (failure, targetCourseId) => {
      if (mountedRef.current && currentCourseIdRef.current === targetCourseId) {
        updateState(() => ({
          asking: null,
        }));
        toast.error(
          { title: "선발 마감 실패", detail: failure.message },
          { dedupeKey: closeErrorKey(targetCourseId) },
        );
      }
    },
  });

  /** 시작: 지금 순서부터 섞기 시작한다. 섞을 까닭이 없으면 바로 뽑는다. */
  const start = (current: CourseLotteryResponse) => {
    toast.dismissByKey(drawErrorKey(courseId));
    updateState(() => ({ lastDrawnAt: null }));
    if (needsShuffle(current)) {
      updateState(() => ({ shown: shuffled(drawPool(current.entrants)) }));
    } else {
      draw.mutate(courseId);
    }
  };

  return {
    lottery,
    shown,
    shuffling,
    switching,
    asking,
    setAsking,
    lastDrawnAt,
    draw,
    close,
    start,
  };
}
