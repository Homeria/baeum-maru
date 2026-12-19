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

const LOTTERY_DRAW_ERROR_KEY = "selection:draw";
const LOTTERY_CLOSE_ERROR_KEY = "selection:close";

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
 * 강좌별 로컬 상태(섞기·확인 창·추첨 시각)와 이전 강좌의 추첨·마감 실패 토스트를 비운다.
 */
export function useLotteryBoard(
  termId: number,
  courseId: number,
  onShufflingChange?: (shuffling: boolean) => void,
) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const dismissByKeyRef = useRef(toast.dismissByKey);
  const prevCourseIdRef = useRef(courseId);

  useEffect(() => {
    dismissByKeyRef.current = toast.dismissByKey;
  });

  useEffect(() => {
    if (prevCourseIdRef.current !== courseId) {
      prevCourseIdRef.current = courseId;
      dismissByKeyRef.current(LOTTERY_DRAW_ERROR_KEY);
      dismissByKeyRef.current(LOTTERY_CLOSE_ERROR_KEY);
    }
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
    mutationFn: () => runLottery(courseId),
    onMutate: () => {
      toast.dismissByKey(LOTTERY_DRAW_ERROR_KEY);
    },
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
      }));
      toast.error(failure.message, { dedupeKey: LOTTERY_DRAW_ERROR_KEY });
      void queryClient.invalidateQueries({ queryKey: ["lottery", courseId] });
    },
  });

  const close = useMutation({
    mutationFn: () => closeSelection(courseId),
    onMutate: () => {
      toast.dismissByKey(LOTTERY_CLOSE_ERROR_KEY);
    },
    onSuccess: () => {
      updateState(() => ({ asking: null }));
      void queryClient.invalidateQueries({ queryKey: ["lottery", courseId] });
      afterChange();
    },
    onError: (failure) => {
      updateState(() => ({
        asking: null,
      }));
      toast.error(failure.message, { dedupeKey: LOTTERY_CLOSE_ERROR_KEY });
    },
  });

  /** 시작: 지금 순서부터 섞기 시작한다. 섞을 까닭이 없으면 바로 뽑는다. */
  const start = (current: CourseLotteryResponse) => {
    toast.dismissByKey(LOTTERY_DRAW_ERROR_KEY);
    updateState(() => ({ lastDrawnAt: null }));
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
    lastDrawnAt,
    draw,
    close,
    start,
  };
}
