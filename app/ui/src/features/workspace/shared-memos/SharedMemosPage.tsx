import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SharedMemoResponse } from "../../../api/generated/SharedMemoResponse";
import { useToast } from "../../../components/overlay/useToast";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { useCan } from "../../gate/auth";
import { createSharedMemo, deleteSharedMemo, listSharedMemos } from "./api";
import { DeleteSharedMemoDialog } from "./DeleteSharedMemoDialog";
import {
  SharedMemoComposer,
  type SharedMemoComposerHandle,
} from "./SharedMemoComposer";
import {
  sharedMemoCreateFailedModal,
  sharedMemoCreatedToast,
  sharedMemoDeleteFailedModal,
  sharedMemoDeletedToast,
  sharedMemoFormErrorFrom,
} from "./sharedMemoData";
import { SharedMemoList } from "./SharedMemoList";
import styles from "./SharedMemosPage.module.css";

/**
 * 공용 메모 탭. 위쪽에 새 메모 쓰는 칸, 아래쪽에 최신순 목록을 한 줄로 보여 준다.
 */
export function SharedMemosPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const canWrite = useCan("writeSharedMemos");
  const composerRef = useRef<SharedMemoComposerHandle>(null);
  const mountedRef = useRef(true);
  const submittingRef = useRef(false);
  const deletingRef = useRef(false);
  const [deleting, setDeleting] = useState<SharedMemoResponse | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const memos = useQuery({
    queryKey: ["shared-memos"],
    queryFn: listSharedMemos,
  });

  const createMutation = useMutation({
    mutationFn: (content: string) => createSharedMemo({ content }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["shared-memos"] });
      toast.ok(sharedMemoCreatedToast());
      if (mountedRef.current) {
        composerRef.current?.reset();
      }
    },
    onError: (error) => {
      const fieldError = sharedMemoFormErrorFrom(error);
      if (fieldError !== null && mountedRef.current) {
        composerRef.current?.showError(fieldError);
        return;
      }
      const { modal, shouldRefetch } = sharedMemoCreateFailedModal(error);
      toast.modal(modal);
      if (shouldRefetch) {
        void queryClient.invalidateQueries({ queryKey: ["shared-memos"] });
      }
    },
    onSettled: () => {
      submittingRef.current = false;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (memo: SharedMemoResponse) => deleteSharedMemo(memo.id),
    onSuccess: (_, memo) => {
      void queryClient.invalidateQueries({ queryKey: ["shared-memos"] });
      toast.ok(sharedMemoDeletedToast(memo.authorName));
      if (mountedRef.current) {
        setDeleting((current) => (current?.id === memo.id ? null : current));
      }
    },
    onError: (error, memo) => {
      if (mountedRef.current) {
        setDeleting((current) => (current?.id === memo.id ? null : current));
      }
      const { modal, shouldRefetch } = sharedMemoDeleteFailedModal(error);
      toast.modal(modal);
      if (shouldRefetch) {
        void queryClient.invalidateQueries({ queryKey: ["shared-memos"] });
      }
    },
    onSettled: () => {
      deletingRef.current = false;
    },
  });

  const items = memos.data?.items ?? [];

  return (
    <div className={styles.pageColumn}>
      {canWrite && (
        <SharedMemoComposer
          ref={composerRef}
          pending={createMutation.isPending}
          onSubmit={(content) => {
            if (!submittingRef.current && !createMutation.isPending) {
              submittingRef.current = true;
              createMutation.mutate(content);
            }
          }}
        />
      )}

      {memos.isPending ? (
        <NoticeBanner message="공용 메모를 불러오는 중입니다…" />
      ) : memos.isError ? (
        <NoticeBanner
          tone="error"
          message={memos.error.message}
          actionLabel="다시 시도"
          onAction={() => void memos.refetch()}
        />
      ) : items.length === 0 ? (
        <NoticeBanner
          message={
            canWrite
              ? "등록된 공용 메모가 없습니다. 위 칸에 다른 직원에게 전할 말을 적어 주세요."
              : "등록된 공용 메모가 없습니다."
          }
        />
      ) : (
        <SharedMemoList items={items} onDeleteRequest={setDeleting} />
      )}

      {deleting !== null && (
        <DeleteSharedMemoDialog
          memo={deleting}
          deleting={deleteMutation.isPending}
          onConfirm={() => {
            if (!deletingRef.current && !deleteMutation.isPending) {
              deletingRef.current = true;
              deleteMutation.mutate(deleting);
            }
          }}
          onCancel={() => {
            if (!deletingRef.current && !deleteMutation.isPending) {
              setDeleting(null);
            }
          }}
        />
      )}
    </div>
  );
}
