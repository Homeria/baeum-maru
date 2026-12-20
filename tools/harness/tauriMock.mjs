/**
 * app/ui/src의 실제 invoke / invokeCommand 호출(29개)에 맞춘 가짜 응답표.
 * 앱 코드를 고치지 않고 일반 Chrome에서 Tauri 명령을 대신한다.
 */
export const DEFAULT_TAURI_COMMANDS = {
  // runMode.ts
  run_mode_state: { mode: "host", leftoverData: false },
  choose_run_mode: null,
  change_run_mode: null,
  // broken-db/api.ts
  startup_state: { state: "ready", backups: [], suggestion: null },
  // devices/api.ts
  host_address: "127.0.0.1",
  open_device_request_count: 0,
  // appCommands.ts
  pick_backup_file: null,
  restart_app: null,
  // pickFolder.ts, saveFile.ts, handover/api.ts
  pick_folder: null,
  save_file: null,
  pick_handover_file: null,
};

/**
 * 기본 시나리오에서는 부르지 않는 명령 목록.
 * 테스트나 시나리오에서 overrides로 덮어쓰지 않으면 오류를 던져 빠진 가짜를 바로 드러낸다.
 */
export const UNCONFIGURED_TAURI_COMMANDS = [
  // broken-db/api.ts
  "preview_broken_db_backup",
  "restore_broken_db",
  // remote/api.ts
  "remote_settings",
  "save_host_address",
  "connect_host",
  "request_device_approval",
  "clear_device_request",
  "remember_approved",
  "check_host_identity",
  "remember_host_identity",
  "forget_host",
  // handover/api.ts
  "handover_file",
  "save_handover_file",
  "abort_handover",
  "handed_over_admins",
  "cancel_handover",
  "preview_take_over",
  "take_over",
];

/**
 * Playwright page에 window.__TAURI_INTERNALS__.invoke를 주입한다.
 * overrides에는 값이나 "(cmd, args)"를 받는 함수 문자열이 아닌 직렬화 가능한 값을 넘긴다.
 * 함수형 응답이 필요하면 mockPage에서 page.exposeFunction 등으로 따로 연결한다.
 */
export async function injectTauriMock(page, overrides = {}) {
  const responses = {
    ...DEFAULT_TAURI_COMMANDS,
    ...overrides,
  };
  const unconfigured = UNCONFIGURED_TAURI_COMMANDS.filter(
    (cmd) => !(cmd in overrides),
  );

  await page.addInitScript(
    ({ responses, unconfigured }) => {
      const unconfiguredSet = new Set(unconfigured);
      window.__TAURI_INTERNALS__ = {
        invoke: async (command) => {
          if (Object.prototype.hasOwnProperty.call(responses, command)) {
            return structuredClone(responses[command]);
          }
          if (unconfiguredSet.has(command)) {
            throw `테스트에서 설정하지 않은 앱 명령입니다: ${command}`;
          }
          throw `알 수 없는 앱 명령입니다: ${command}`;
        },
      };
    },
    { responses, unconfigured },
  );
}
