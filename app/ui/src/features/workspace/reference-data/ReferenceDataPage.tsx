import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Tabs, type TabItem } from "../../../components/tabs/Tabs";
import { listCourses } from "../courses";
import { InstructorsPage } from "../instructors";
import { PriorityReasonsPage } from "../priority-reasons";
import { RoomsPage } from "../rooms";
import { SubjectsPage } from "../subjects";
import { listTerms } from "../terms";
import { courseCountsByReference } from "./courseCounts";
import { OrganizationNameControl } from "./OrganizationNameControl";
import styles from "../../../components/tabs/SubTabPage.module.css";

type ListKey = "subjects" | "rooms" | "instructors" | "priorityReasons";

const LISTS: readonly TabItem<ListKey>[] = [
  { key: "subjects", label: "과목" },
  { key: "rooms", label: "강의실" },
  { key: "instructors", label: "강사" },
  { key: "priorityReasons", label: "우선 배정 사유" },
];

/**
 * 기초 정보 탭. 학기가 바뀌어도 이어지는 목록을 작은 탭으로 나눠 보여 준다.
 *
 * 한 번 등록해 두고 강좌를 열 때 고르는 목록이라, 매일 쓰는 탭과 떼어 둔다.
 * 최근 학기가 있으면 과목·강의실·강사 표에 그 학기 강좌 수를 함께 보여 준다.
 * 관리자는 오른쪽에서 기관 이름도 고칠 수 있다(BR-O1).
 */
export function ReferenceDataPage() {
  const [list, setList] = useState<ListKey>("subjects");
  const [orgNotice, setOrgNotice] = useState<string | null>(null);

  const terms = useQuery({ queryKey: ["terms"], queryFn: listTerms });
  const latestTerm = terms.data?.items[0] ?? null;
  const latestTermId = latestTerm?.id ?? null;
  const courses = useQuery({
    queryKey: ["courses", latestTermId],
    queryFn: () => listCourses(latestTermId ?? 0),
    enabled: latestTermId !== null,
  });

  const courseCounts = useMemo(
    () => (courses.data ? courseCountsByReference(courses.data.items) : null),
    [courses.data],
  );
  const subjectCourseSummary =
    latestTerm && courseCounts
      ? { termName: latestTerm.name, counts: courseCounts.bySubject }
      : undefined;
  const roomCourseSummary =
    latestTerm && courseCounts
      ? { termName: latestTerm.name, counts: courseCounts.byRoom }
      : undefined;
  const instructorCourseSummary =
    latestTerm && courseCounts
      ? { termName: latestTerm.name, counts: courseCounts.byInstructor }
      : undefined;

  return (
    <div className={styles.page}>
      <Tabs
        label="기초 정보"
        items={LISTS}
        selected={list}
        onSelect={(next) => {
          setOrgNotice(null);
          setList(next);
        }}
        endSlot={<OrganizationNameControl onSaved={setOrgNotice} />}
      />
      {orgNotice && <NoticeBanner message={orgNotice} />}
      <div role="tabpanel" className={styles.content}>
        {list === "subjects" && (
          <SubjectsPage termCourseSummary={subjectCourseSummary} />
        )}
        {list === "rooms" && (
          <RoomsPage termCourseSummary={roomCourseSummary} />
        )}
        {list === "instructors" && (
          <InstructorsPage termCourseSummary={instructorCourseSummary} />
        )}
        {list === "priorityReasons" && <PriorityReasonsPage />}
      </div>
    </div>
  );
}
