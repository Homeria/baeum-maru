import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CourseLotteryResponse } from "../../../api/generated/CourseLotteryResponse";
import type { EntrantResponse } from "../../../api/generated/EntrantResponse";
import { closeSelection, getLottery, runLottery } from "./api";
import {
  SHUFFLE_INTERVAL_MS,
  drawPool,
  needsShuffle,
  shuffled,
} from "./selectionData";

/**
 * 강좌 하나의 추첨 조회, 섞기 타이머, 추첨·마감 변이와 확인 창 상태.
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
  });
  // 섞는 동안 보여 주는 순서. 섞지 않을 때는 null
  const [shown, setShown] = useState<readonly EntrantResponse[] | null>(null);
  const [asking, setAsking] = useState<"redraw" | "close" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastDrawnAt, setLastDrawnAt] = useState<Date | null>(null);
  const shuffling = shown !== null;

  useEffect(() => {
    onShufflingChange?.(shuffling);
  }, [shuffling, onShufflingChange]);

  useEffect(() => {
    if (!shuffling) {
      return;
    }
    const timer = setInterval(() => {
      setShown((prev) => (prev ? shuffled(prev) : prev));
    }, SHUFFLE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [shuffling]);

  const afterChange = () => {
    void queryClient.invalidateQueries({
      queryKey: ["course-statuses", termId],
    });
    void queryClient.invalidateQueries({ queryKey: ["selections", termId] });
    void queryClient.invalidateQueries({ queryKey: ["applications"] });
  };

  const draw = useMutation({
    mutationFn: () => runLottery(courseId),
    onSuccess: (result) => {
      queryClient.setQueryData(["lottery", courseId], result);
      setShown(null);
      setAsking(null);
      setLastDrawnAt(new Date());
      afterChange();
    },
    onError: (failure) => {
      setShown(null);
      setAsking(null);
      setError(failure.message);
      void queryClient.invalidateQueries({ queryKey: ["lottery", courseId] });
    },
  });

  const close = useMutation({
    mutationFn: () => closeSelection(courseId),
    onSuccess: () => {
      setAsking(null);
      void queryClient.invalidateQueries({ queryKey: ["lottery", courseId] });
      afterChange();
    },
    onError: (failure) => {
      setAsking(null);
      setError(failure.message);
    },
  });

  /** 시작: 지금 순서부터 섞기 시작한다. 섞을 까닭이 없으면 바로 뽑는다. */
  const start = (current: CourseLotteryResponse) => {
    setError(null);
    if (needsShuffle(current)) {
      setShown(shuffled(drawPool(current.entrants)));
    } else {
      draw.mutate();
    }
  };

  return {
    lottery,
    shown,
    shuffling,
    asking,
    setAsking,
    error,
    lastDrawnAt,
    draw,
    close,
    start,
  };
}
