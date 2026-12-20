import { expect, test } from "@playwright/test";
import { inspectLayout } from "../look/inspect.mjs";

test("(a) 글자가 칸을 넘치는 요소는 넘침으로 잡힌다", async ({ page }) => {
  await page.setContent(`
    <!doctype html>
    <html lang="ko">
      <body style="margin: 16px; font-family: sans-serif;">
        <p style="width: 60px; white-space: nowrap; overflow: hidden;">
          아주 긴 문장이 가로로 넘칩니다
        </p>
        <div style="width: 60px; white-space: nowrap; overflow: hidden;">
          아주 긴 div 문장이 넘칩니다
        </div>
        <p style="width: 120px; height: 18px; line-height: 18px; overflow: hidden;">
          첫째 줄<br />둘째 줄<br />셋째 줄
        </p>
      </body>
    </html>
  `);

  const result = await inspectLayout(page);
  expect(result.overflow.length).toBeGreaterThanOrEqual(3);
  expect(result.overflow.some((item) => item.includes("p ") && item.includes("가로 넘침"))).toBe(true);
  expect(result.overflow.some((item) => item.includes("div ") && item.includes("가로 넘침"))).toBe(true);
  expect(result.overflow.some((item) => item.includes("세로 넘침"))).toBe(true);
});

test("(b) 겹치는 두 버튼은 겹침으로 잡힌다", async ({ page }) => {
  await page.setContent(`
    <!doctype html>
    <html lang="ko">
      <body style="margin: 16px; font-family: sans-serif;">
        <div style="display: flex; align-items: center;">
          <button type="button" style="width: 80px; height: 36px;">저장</button>
          <button type="button" style="width: 80px; height: 36px; margin-left: -30px;">취소</button>
        </div>
      </body>
    </html>
  `);

  const result = await inspectLayout(page);
  expect(result.overlap.length).toBeGreaterThanOrEqual(1);
  expect(
    result.overlap.some((item) => item.includes("저장") && item.includes("취소")),
  ).toBe(true);
});

test("(c) 의도된 스크롤·말줄임·화면 읽기용 숨김·열린 dialog 뒤 본문은 오탐이 없다", async ({
  page,
}) => {
  await page.setContent(`
    <!doctype html>
    <html lang="ko">
      <head>
        <style>
          .visually-hidden {
            position: absolute;
            clip-path: inset(50%);
            overflow: hidden;
            width: 1px;
            height: 1px;
            margin: -1px;
            padding: 0;
            border: 0;
            white-space: nowrap;
          }
        </style>
      </head>
      <body style="margin: 16px; font-family: sans-serif;">
        <div style="width: 120px; height: 40px; overflow: auto; border: 1px solid #ccc;">
          <p style="margin: 0; white-space: nowrap;">스크롤 안에서 가로로 길게 이어지는 문장입니다</p>
          <p style="margin: 0;">둘째 줄</p>
          <p style="margin: 0;">셋째 줄</p>
        </div>
        <div style="width: 100px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
          말줄임으로 처리되는 아주 긴 이름입니다
        </div>
        <span class="visually-hidden">화면 읽기 프로그램 전용 안내 문구</span>
      </body>
    </html>
  `);

  const normalResult = await inspectLayout(page);
  expect(normalResult.overflow).toEqual([]);
  expect(normalResult.overlap).toEqual([]);

  await page.setContent(`
    <!doctype html>
    <html lang="ko">
      <body style="margin: 16px; font-family: sans-serif;">
        <main>
          <p style="width: 40px; white-space: nowrap; overflow: hidden;">
            열린 dialog 뒤쪽의 넘치는 본문 문장
          </p>
          <div>
            <button type="button" style="width: 80px; height: 36px;">뒤 버튼1</button>
            <button type="button" style="width: 80px; height: 36px; margin-left: -40px;">뒤 버튼2</button>
          </div>
        </main>
        <dialog id="modal" style="padding: 24px; width: 320px;">
          <p style="margin: 0 0 12px;">확인 창 내용</p>
          <button type="button" style="padding: 8px 16px;">확인</button>
        </dialog>
      </body>
    </html>
  `);
  await page.evaluate(() => {
    document.getElementById("modal").showModal();
  });

  const dialogResult = await inspectLayout(page);
  expect(dialogResult.overflow).toEqual([]);
  expect(dialogResult.overlap).toEqual([]);
});

test("(d) 문서 가로 스크롤이 생기면 잡힌다", async ({ page }) => {
  await page.setContent(`
    <!doctype html>
    <html lang="ko">
      <body style="margin: 0; font-family: sans-serif;">
        <div style="width: 1600px; height: 40px;">넓은 상자</div>
      </body>
    </html>
  `);

  const result = await inspectLayout(page);
  expect(
    result.overflow.some((item) => item.includes("document 가로 넘침")),
  ).toBe(true);
});
