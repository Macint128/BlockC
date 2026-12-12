# BlockC

React와 실제 **Scratch Blocks 2.2**로 만드는 C 블록 코딩 IDE. 변수·포인터·제어·연산·함수·입출력 블록에서 C 소스를 생성하고, 포인터의 원본을 블록 ID 커넥터로 연결합니다.

## 웹 개발

```bash
corepack enable
corepack prepare pnpm@10.18.0 --activate
pnpm install --frozen-lockfile
pnpm dev
```

Node.js 22, 포트 3000. `pnpm check`, `pnpm test`, `pnpm build`로 검증하고 `pnpm start`로 프로덕션 서버를 실행합니다. 루트는 웹 앱이고 `mobile/`은 자체 의존성을 가진 Expo 동반 앱입니다.

## 편집기

프로젝트 파일은 `.blockc` 확장자의 버전된 JSON이며 Scratch Blocks XML, 타깃, 확장 목록을 포함합니다. 저장 버튼과 Cmd/Ctrl+S는 **현재 기기의 localStorage**에 저장합니다. 내보낸 프로젝트를 다른 기기에서 가져올 수 있습니다. C 소스는 블록에서 자동 생성되므로 직접 입력보다 블록을 수정해야 합니다.

포인터 원본은 변수 이름이 아닌 선언 블록 ID입니다. 커넥터 탭에서 연결·해제하고, 문제 패널에서 삭제·타입·범위 진단을 확인합니다. SDK 유형 확장은 타깃과 전용 블록을 제공하고 include 유형 확장은 헤더를 추가합니다. 첫 SDK는 **PSPDEV**입니다.

## 빌드

- **WASM Linux:** v86 WebAssembly 에뮬레이터 안의 실제 32비트 Linux에서 C를 컴파일합니다. 커널과 컴파일러 포함 rootfs를 먼저 만들어 설치해야 합니다. [Linux 이미지 및 실행](docs/linux-build.md)을 참고하세요. 이미지를 포함하지 않은 웹 번들이 빌드되었다고 Linux VM까지 실행된 것은 아닙니다.
- **PSPDEV:** GitHub Actions의 PSPDEV 컨테이너에서 MIPS 코드와 EBOOT.PBP를 생성합니다. 편집기의 GitHub 빌드 메뉴에서 현재 소스를 Base64로 복사하고 `pspdev.yml`의 `source_b64` 입력에 붙여 넣으세요. [GitHub 빌드](docs/github-build.md).
- **Expo iOS:** 같은 웹 편집기를 WebView로 사용합니다. 배포된 HTTPS 웹 주소가 필요합니다. GitHub macOS 작업에서 서명 없는 시뮬레이터 앱을 빌드하며 실기기 IPA에는 Apple Developer/EAS 자격이 별도로 필요합니다. [모바일 설정](docs/mobile.md).

`BLOCKC_GITHUB_REPOSITORY=owner/BlockC`는 서버의 공개 저장소 이름만 설정합니다. 앱에 GitHub 토큰을 넣거나 사용자 C를 웹 서버 프로세스에서 실행하지 않습니다. 외부 Linux 이미지 URL을 사용한다면 CORS를 허용해야 합니다.

## 구조

```text
client/src/blockc/   Scratch Blocks 컴포넌트, C 생성기, 커넥터
client/src/build/    브라우저 Linux 빌드 어댑터
shared/blockc/       SDK/include 확장 메타데이터
mobile/             Expo iOS 클라이언트
examples/           C 및 PSP 예제
.github/workflows/  웹, PSP, Linux 이미지, iOS 빌드
```

Linux 이미지 작업, PSP 교차 컴파일 및 Xcode 작업은 서로 다른 환경입니다. v86는 64비트 Linux를 지원하지 않으므로 PSPDEV x86_64 도구를 브라우저 VM에 그대로 넣지 않습니다.

이 프로젝트는 Sony 또는 Scratch 재단의 공식 제품이 아닙니다. PSPDEV는 커뮤니티 SDK입니다. 사용한 공개 소프트웨어의 라이선스는 [THIRD_PARTY.md](THIRD_PARTY.md)에 기록합니다.
