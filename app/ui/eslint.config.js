import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";

const TAURI_PATTERN = {
  group: ["@tauri-apps/*"],
  message:
    "앱 명령은 src/api/appCommands.ts에서만 부릅니다 (ADR 0028, conventions.md).",
};

const DEEP_FEATURE_FROM_APP = {
  regex: "^(?:\\.\\./)+features/(?:gate|workspace)/[^/]+/.+",
  message:
    "기능 폴더는 index.ts 목차로만 가져옵니다 (예: ../features/workspace/courses, ADR 0028).",
};

const DEEP_SIBLING_FEATURE = {
  regex: "^\\.\\./[^/.]+/.+",
  message:
    "다른 기능의 안쪽 파일은 직접 가져오지 말고 폴더 목차(index.ts)를 쓰세요 (ADR 0028).",
};

const DEEP_OTHER_GROUP_FEATURE = {
  regex: "^\\.\\./\\.\\./(?:gate|workspace)/[^/]+/.+",
  message:
    "다른 기능의 안쪽 파일은 직접 가져오지 말고 폴더 목차(index.ts)를 쓰세요 (ADR 0028).",
};

const UP_TO_APP_FROM_FEATURE = {
  regex: "^(?:\\.\\./)+app(?:/|$)",
  message: "features 층은 app 층을 부를 수 없습니다 (ADR 0028).",
};

const COMPONENTS_LAYER_PATTERNS = [
  TAURI_PATTERN,
  {
    regex: "^(?:\\.\\./)+(?:app|features|api)(?:/|$)",
    message:
      "components 층은 app·features·api 층을 부를 수 없습니다 (ADR 0028).",
  },
];

/** ADR 0028의 기능 폴더 목록. */
const ALL_FEATURES = {
  gate: ["auth", "broken-db", "handover", "remote", "run-mode", "setup-basics"],
  workspace: [
    "access-logs",
    "applications",
    "backups",
    "courses",
    "devices",
    "instructors",
    "intake",
    "members",
    "priority-reasons",
    "reference-data",
    "rooms",
    "selection",
    "selection-results",
    "staff",
    "subjects",
    "terms",
  ],
};

/**
 * ADR 0028의 기능끼리 부르는 방향 표 (순환 금지).
 * 새 화살표가 필요하면 ADR 0028의 표를 먼저 고치고 여기에 반영한다.
 */
const ALLOWED_FEATURE_DEPS = {
  "gate/auth": [],
  "gate/broken-db": ["workspace/backups"],
  "gate/handover": ["gate/auth"],
  "gate/remote": ["gate/handover", "gate/run-mode"],
  "gate/run-mode": ["gate/auth", "gate/handover"],
  "gate/setup-basics": [
    "workspace/priority-reasons",
    "workspace/rooms",
    "workspace/subjects",
  ],
  "workspace/access-logs": [],
  "workspace/applications": [
    "gate/auth",
    "workspace/courses",
    "workspace/members",
    "workspace/priority-reasons",
    "workspace/rooms",
    "workspace/selection-results",
    "workspace/terms",
  ],
  "workspace/backups": ["gate/handover"],
  "workspace/courses": [
    "gate/auth",
    "workspace/instructors",
    "workspace/rooms",
    "workspace/subjects",
    "workspace/terms",
  ],
  "workspace/devices": ["gate/run-mode"],
  "workspace/instructors": ["gate/auth"],
  "workspace/intake": [
    "gate/auth",
    "workspace/applications",
    "workspace/courses",
    "workspace/members",
    "workspace/priority-reasons",
    "workspace/rooms",
    "workspace/selection-results",
    "workspace/terms",
  ],
  "workspace/members": ["gate/auth"],
  "workspace/priority-reasons": ["gate/auth"],
  "workspace/reference-data": [
    "workspace/instructors",
    "workspace/priority-reasons",
    "workspace/rooms",
    "workspace/subjects",
  ],
  "workspace/rooms": ["gate/auth"],
  "workspace/selection": ["workspace/courses", "workspace/terms"],
  "workspace/selection-results": [
    "gate/auth",
    "workspace/courses",
    "workspace/terms",
  ],
  "workspace/staff": [
    "gate/auth",
    "workspace/access-logs",
    "workspace/backups",
    "workspace/devices",
  ],
  "workspace/subjects": ["gate/auth"],
  "workspace/terms": [],
};

const FEATURE_BASE_PATTERNS = [
  TAURI_PATTERN,
  UP_TO_APP_FROM_FEATURE,
  DEEP_SIBLING_FEATURE,
  DEEP_OTHER_GROUP_FEATURE,
];

function featureDepConfigs() {
  const configs = [];
  for (const [group, names] of Object.entries(ALL_FEATURES)) {
    for (const name of names) {
      const key = `${group}/${name}`;
      const allowed = new Set(ALLOWED_FEATURE_DEPS[key] ?? []);
      const forbiddenPaths = [];
      for (const [targetGroup, targetNames] of Object.entries(ALL_FEATURES)) {
        for (const targetName of targetNames) {
          const targetKey = `${targetGroup}/${targetName}`;
          if (targetKey === key || allowed.has(targetKey)) {
            continue;
          }
          const specifier =
            targetGroup === group
              ? `../${targetName}`
              : `../../${targetGroup}/${targetName}`;
          forbiddenPaths.push({
            name: specifier,
            message: `${key}에서 ${targetKey}를 부르는 방향은 ADR 0028 표에 없습니다.`,
          });
        }
      }
      configs.push({
        files: [`src/features/${group}/${name}/*.{ts,tsx}`],
        ignores: ["**/*.test.{ts,tsx}"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: forbiddenPaths,
              patterns: FEATURE_BASE_PATTERNS,
            },
          ],
        },
      });
    }
  }
  return configs;
}

export default defineConfig([
  globalIgnores(["dist", "src/api/generated"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      // React Compiler 규칙 포함
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      prettier,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // [docs/conventions.md]: 이름 붙은 export만
      "no-restricted-exports": [
        "error",
        {
          restrictDefaultExports: {
            direct: true,
            named: true,
            defaultFrom: true,
            namedFrom: true,
            namespaceFrom: true,
          },
        },
      ],
    },
  },
  // ADR 0028: 호스트 요청(fetch·SSE 등)은 src/api/client.ts 한 곳만 쓴다
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/api/client.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "fetch",
          message: "호스트 요청은 src/api/client.ts를 통하세요 (ADR 0028).",
        },
        {
          name: "EventSource",
          message: "변경 알림은 src/api/changes.ts를 통하세요 (ADR 0028).",
        },
        {
          name: "WebSocket",
          message: "호스트 통신은 src/api/client.ts를 통하세요 (ADR 0028).",
        },
        {
          name: "XMLHttpRequest",
          message: "호스트 요청은 src/api/client.ts를 통하세요 (ADR 0028).",
        },
      ],
    },
  },
  // ADR 0028: lib 층은 다른 층을 부르지 않는다
  {
    files: ["src/lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            TAURI_PATTERN,
            {
              group: ["../*"],
              message: "lib 층은 다른 층을 부를 수 없습니다 (ADR 0028).",
            },
          ],
        },
      ],
    },
  },
  // ADR 0028: api 층은 app·features·components를 부르지 않고, Tauri는 appCommands.ts만
  {
    files: ["src/api/**/*.{ts,tsx}"],
    ignores: ["src/api/appCommands.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            TAURI_PATTERN,
            {
              regex: "^(?:\\.\\./)+(?:app|features|components)(?:/|$)",
              message:
                "api 층은 app·features·components 층을 부를 수 없습니다 (ADR 0028).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/api/appCommands.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?:\\.\\./)+(?:app|features|components)(?:/|$)",
              message:
                "api 층은 app·features·components 층을 부를 수 없습니다 (ADR 0028).",
            },
          ],
        },
      ],
    },
  },
  // ADR 0028: components 층은 app·features·api를 부르지 않는다
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: COMPONENTS_LAYER_PATTERNS },
      ],
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...COMPONENTS_LAYER_PATTERNS,
            {
              regex: "^\\.\\./(?:surface|overlay|shell|tabs)(?:/|$)",
              message:
                "components/ui는 상위 부품 층을 부를 수 없습니다 (ADR 0028).",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "src/components/surface/**/*.{ts,tsx}",
      "src/components/overlay/**/*.{ts,tsx}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...COMPONENTS_LAYER_PATTERNS,
            {
              regex: "^\\.\\./shell(?:/|$)",
              message:
                "surface·overlay는 shell 층을 부를 수 없습니다 (ADR 0028).",
            },
          ],
        },
      ],
    },
  },
  // ADR 0028: app 층은 기능 폴더의 index.ts 목차만 가져온다
  {
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [TAURI_PATTERN, DEEP_FEATURE_FROM_APP] },
      ],
    },
  },
  // ADR 0028: features 층(테스트 포함)은 타 기능 안쪽 파일과 Tauri를 직접 부르지 않는다
  {
    files: ["src/features/*/*/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            TAURI_PATTERN,
            DEEP_SIBLING_FEATURE,
            DEEP_OTHER_GROUP_FEATURE,
          ],
        },
      ],
    },
  },
  // ADR 0028: 기능끼리 부르는 방향 표 강제 (순환 금지)
  ...featureDepConfigs(),
  {
    // 도구가 default export를 요구함
    files: ["vite.config.ts"],
    rules: { "no-restricted-exports": "off" },
  },
]);
