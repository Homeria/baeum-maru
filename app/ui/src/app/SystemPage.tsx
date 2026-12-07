import { useState } from "react";
import { Tabs, type TabItem } from "../components/tabs/Tabs";
import styles from "../components/tabs/SubTabPage.module.css";
import { BackupPanel } from "../features/workspace/backups";
import { DevicePanel } from "../features/workspace/devices";

/** 기기·백업 화면 안의 작은 탭 키. */
export type SystemTab = "devices" | "backups";

const LISTS: readonly TabItem<SystemTab>[] = [
  { key: "devices", label: "기기" },
  { key: "backups", label: "백업" },
];

/** {@link SystemPage}의 속성. */
export interface SystemPageProps {
  /** 외부(예: 하단 알림 "확인하기")에서 특정 작은 탭을 열 때 넘긴다. */
  activeTab?: SystemTab;
  /** 작은 탭이 바뀔 때 호출된다. */
  onTabChange?: (tab: SystemTab) => void;
}

/** 기기·백업 탭: 승인된 기기·승인 요청과 백업·복원. 관리자에게만 보인다 (BR-K3). */
export function SystemPage({ activeTab, onTabChange }: SystemPageProps) {
  const [internalTab, setInternalTab] = useState<SystemTab>("devices");
  const list = activeTab ?? internalTab;

  const select = (next: SystemTab) => {
    if (activeTab === undefined) {
      setInternalTab(next);
    }
    onTabChange?.(next);
  };

  return (
    <div className={styles.page}>
      <Tabs label="기기·백업" items={LISTS} selected={list} onSelect={select} />
      <div role="tabpanel" className={styles.content}>
        {list === "devices" && <DevicePanel />}
        {list === "backups" && <BackupPanel />}
      </div>
    </div>
  );
}
